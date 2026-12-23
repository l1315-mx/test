import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { extractIngredientKeys } from '@/lib/ingredients';
import { getSessionMember } from '@/lib/passkey-session';
import { parseRecipeFromHtml } from '@/lib/recipe-html-parser';
import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from '@/lib/smart-tagging';
import type { Recipe } from '@/lib/types';

const MAX_BATCH_ITEMS = 15;
const MAX_HTML_CHARS_PER_FILE = 4_000_000;
const MAX_TOTAL_BATCH_BYTES = 12_000_000; // Stay safely under Cloud Run 32 MB limit & avoid heap spikes

interface BatchItemInput {
  html?: string;
  fileName?: string;
  subfolderName?: string;
  heroMediaId?: string;
}

export interface BatchImportItemResult {
  fileName: string;
  status: 'imported' | 'skipped' | 'error';
  id?: string;
  title?: string;
  collectionName?: string;
  reason?: string;
}

function sanitizeOptionalUrl(raw: unknown, maxLen: number): string {
  const val = typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
  if (!val || val.startsWith('https://') || val.startsWith('http://')) {
    return val;
  }
  return '';
}

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_TOTAL_BATCH_BYTES) {
      return NextResponse.json(
        { error: 'Batch payload exceeds 12 MB limit. Please import fewer files per batch.' },
        { status: 413 }
      );
    }

    const body = (await request.json()) as {
      items?: BatchItemInput[];
      collectionIds?: string[];
      createSubfolderCollections?: boolean;
      folderCollectionName?: string;
    };

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: 'Please provide at least one HTML recipe file.' },
        { status: 400 }
      );
    }

    if (rawItems.length > MAX_BATCH_ITEMS) {
      return NextResponse.json(
        { error: `Please send at most ${MAX_BATCH_ITEMS} HTML files per batch.` },
        { status: 400 }
      );
    }

    let totalHtmlBytes = 0;
    for (const item of rawItems) {
      if (typeof item.html === 'string') {
        totalHtmlBytes += Buffer.byteLength(item.html, 'utf8');
        if (totalHtmlBytes > MAX_TOTAL_BATCH_BYTES) {
          return NextResponse.json(
            { error: 'Batch HTML size exceeds 12 MB limit. Please import fewer files per batch.' },
            { status: 413 }
          );
        }
      }
    }

    const db = getAdminDb();
    const baseCollectionIds = Array.isArray(body.collectionIds)
      ? body.collectionIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, 20)
      : [];
    const createSubfolderCollections = Boolean(body.createSubfolderCollections);
    const folderCollectionName =
      typeof body.folderCollectionName === 'string'
        ? body.folderCollectionName.trim().slice(0, 60)
        : '';

    // Load existing collections once so subfolder/folder names reuse existing tabs cleanly
    const existingColsSnap = await db.collection('collections').get();
    const collectionByLowerName = new Map<string, { id: string; name: string }>();
    for (const doc of existingColsSnap.docs) {
      const data = doc.data();
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      if (name) {
        collectionByLowerName.set(name.toLowerCase(), { id: doc.id, name });
      }
    }

    const createdCollections: Array<{ id: string; name: string }> = [];

    const ensureCollectionByName = async (
      rawName: string
    ): Promise<{ id: string; name: string } | null> => {
      const cleanName = rawName.trim().slice(0, 60);
      if (!cleanName) return null;
      const key = cleanName.toLowerCase();
      const existing = collectionByLowerName.get(key);
      if (existing) return existing;

      const payload = {
        name: cleanName,
        description: 'Created from HTML recipe folder import',
        createdBy: session.member.uid,
        createdByName: session.member.displayName,
        createdAt: new Date().toISOString(),
      };
      const ref = await db.collection('collections').add(payload);
      const created = { id: ref.id, name: cleanName };
      collectionByLowerName.set(key, created);
      createdCollections.push(created);
      return created;
    };

    // Optional single collection for a flat folder import
    let sharedFolderCol: { id: string; name: string } | null = null;
    if (folderCollectionName) {
      sharedFolderCol = await ensureCollectionByName(folderCollectionName);
    }

    const results: BatchImportItemResult[] = [];
    let importedCount = 0;
    let skippedCount = 0;
    const writeBatch = db.batch();
    let batchWrites = 0;

    for (const item of rawItems) {
      const fileName =
        typeof item.fileName === 'string' && item.fileName.trim()
          ? item.fileName.trim().slice(0, 200)
          : 'recipe.html';
      const rawHtml = typeof item.html === 'string' ? item.html.trim() : '';

      if (!rawHtml) {
        skippedCount += 1;
        results.push({
          fileName,
          status: 'skipped',
          reason: 'Empty HTML file.',
        });
        continue;
      }

      if (rawHtml.length > MAX_HTML_CHARS_PER_FILE) {
        skippedCount += 1;
        results.push({
          fileName,
          status: 'skipped',
          reason: 'File exceeds 4 MB limit.',
        });
        continue;
      }

      try {
        const draft = parseRecipeFromHtml(rawHtml, { fileName });
        const title = (draft.title || '').trim().slice(0, 140);
        const ingredientsText = (draft.ingredientsText || '').trim().slice(0, 12000);
        const cleanSteps = (draft.steps || [])
          .map((s) => s.trim().slice(0, 2000))
          .filter(Boolean)
          .slice(0, 80);

        // Skip non-recipe files (e.g., index.html table of contents) that have neither ingredients nor steps
        if (!title || (!ingredientsText && cleanSteps.length === 0)) {
          skippedCount += 1;
          results.push({
            fileName,
            status: 'skipped',
            title: title || undefined,
            reason: 'No recipe ingredients or steps detected.',
          });
          continue;
        }

        const itemCollectionIds = new Set<string>(baseCollectionIds);
        let appliedCollectionName: string | undefined;

        if (sharedFolderCol) {
          itemCollectionIds.add(sharedFolderCol.id);
          appliedCollectionName = sharedFolderCol.name;
        }

        if (
          createSubfolderCollections &&
          typeof item.subfolderName === 'string' &&
          item.subfolderName.trim()
        ) {
          const subCol = await ensureCollectionByName(item.subfolderName);
          if (subCol) {
            itemCollectionIds.add(subCol.id);
            appliedCollectionName = subCol.name;
          }
        }

        const heroMediaId =
          typeof item.heroMediaId === 'string' ? item.heroMediaId.trim().slice(0, 100) : '';
        const finalIngredients = ingredientsText || 'See directions for ingredients.';
        const finalSteps =
          cleanSteps.length > 0 ? cleanSteps : ['See ingredients and notes for preparation.'];

        const now = new Date().toISOString();
        const rawDraftTags = Array.isArray(draft.tags)
          ? draft.tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().toLowerCase().slice(0, 40))
              .filter(Boolean)
          : [];
        const smartAnalysis = analyzeRecipeForTagsAndGroup({
          title,
          summary: (draft.summary || '').trim().slice(0, 400),
          ingredientsText: finalIngredients,
          steps: finalSteps,
          tags: rawDraftTags,
          prepMinutes: Math.min(1440, Math.max(0, Number(draft.prepMinutes) || 0)),
          cookMinutes: Math.min(2880, Math.max(0, Number(draft.cookMinutes) || 0)),
          collectionNames: appliedCollectionName ? [appliedCollectionName] : [],
        });
        const mergedTags = mergeSmartTags(rawDraftTags, smartAnalysis.suggestedTags, 10);

        const recipeData: Omit<Recipe, 'id'> = {
          title,
          summary: (draft.summary || '').trim().slice(0, 400),
          sourceName: (draft.sourceName || 'Imported HTML').trim().slice(0, 100),
          sourceUrl: sanitizeOptionalUrl(draft.sourceUrl, 500),
          prepMinutes: Math.min(1440, Math.max(0, Number(draft.prepMinutes) || 0)),
          cookMinutes: Math.min(2880, Math.max(0, Number(draft.cookMinutes) || 0)),
          servings: Math.min(100, Math.max(1, Number(draft.servings) || 4)),
          servingsLabel:
            typeof draft.servingsLabel === 'string' && draft.servingsLabel.trim()
              ? draft.servingsLabel.trim().slice(0, 40)
              : 'servings',
          ingredientsText: finalIngredients,
          ingredientKeys: extractIngredientKeys(finalIngredients),
          steps: finalSteps,
          tags: mergedTags,
          collections: Array.from(itemCollectionIds).slice(0, 20),
          heroImageUrl: heroMediaId ? '' : sanitizeOptionalUrl(draft.heroImageUrl, 1000),
          heroMediaId,
          scanMediaIds: [],
          createdBy: session.member.uid,
          createdByName: session.member.displayName,
          updatedBy: session.member.uid,
          updatedByName: session.member.displayName,
          createdAt: now,
          updatedAt: now,
        };

        const ref = db.collection('recipes').doc();
        writeBatch.set(ref, recipeData);
        batchWrites += 1;
        importedCount += 1;
        results.push({
          fileName,
          status: 'imported',
          id: ref.id,
          title,
          collectionName: appliedCollectionName,
        });
      } catch (itemErr) {
        console.error(`Batch HTML import item error (${fileName}):`, itemErr);
        skippedCount += 1;
        results.push({
          fileName,
          status: 'error',
          reason: 'Could not parse or save this file.',
        });
      }
    }

    if (batchWrites > 0) {
      await writeBatch.commit();
    }

    return NextResponse.json({
      results,
      importedCount,
      skippedCount,
      createdCollections,
    });
  } catch (err) {
    console.error('POST /api/recipes/import-html-batch error:', err);
    return NextResponse.json(
      { error: 'Could not complete HTML folder import.' },
      { status: 500 }
    );
  }
}
