import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';
import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from '@/lib/smart-tagging';

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      createCategoryCollections?: boolean;
      onlyUntagged?: boolean;
    };

    const createCategoryCollections = Boolean(body.createCategoryCollections);
    const onlyUntagged = Boolean(body.onlyUntagged);

    const db = getAdminDb();
    const [recipesSnap, colsSnap] = await Promise.all([
      db.collection('recipes').get(),
      db.collection('collections').get(),
    ]);

    const colNameById = new Map<string, string>();
    const colIdByLowerName = new Map<string, string>();
    for (const doc of colsSnap.docs) {
      const name = typeof doc.data().name === 'string' ? doc.data().name.trim() : '';
      if (name) {
        colNameById.set(doc.id, name);
        colIdByLowerName.set(name.toLowerCase(), doc.id);
      }
    }

    const createdCollections: string[] = [];

    const ensureCollection = async (name: string, description: string): Promise<string> => {
      const key = name.toLowerCase();
      const existing = colIdByLowerName.get(key);
      if (existing) return existing;

      const ref = await db.collection('collections').add({
        name,
        description,
        createdBy: session.member.uid,
        createdByName: session.member.displayName,
        createdAt: new Date().toISOString(),
      });
      colNameById.set(ref.id, name);
      colIdByLowerName.set(key, ref.id);
      createdCollections.push(name);
      return ref.id;
    };

    let updatedCount = 0;
    const now = new Date().toISOString();
    let batch = db.batch();
    let batchOps = 0;

    for (const doc of recipesSnap.docs) {
      const data = doc.data();
      const existingTags = Array.isArray(data.tags)
        ? data.tags.filter((t): t is string => typeof t === 'string')
        : [];
      const existingCollections = Array.isArray(data.collections)
        ? data.collections.filter((c): c is string => typeof c === 'string')
        : [];

      if (onlyUntagged && existingTags.length > 0 && !createCategoryCollections) {
        continue;
      }

      const collectionNames = existingCollections
        .map((id) => colNameById.get(id) || '')
        .filter(Boolean);

      const analysis = analyzeRecipeForTagsAndGroup({
        title: typeof data.title === 'string' ? data.title : '',
        summary: typeof data.summary === 'string' ? data.summary : '',
        ingredientsText: typeof data.ingredientsText === 'string' ? data.ingredientsText : '',
        steps: Array.isArray(data.steps)
          ? data.steps.filter((s): s is string => typeof s === 'string')
          : [],
        tags: existingTags,
        prepMinutes: typeof data.prepMinutes === 'number' ? data.prepMinutes : 0,
        cookMinutes: typeof data.cookMinutes === 'number' ? data.cookMinutes : 0,
        collectionNames,
      });

      const nextTags =
        onlyUntagged && existingTags.length > 0
          ? existingTags
          : mergeSmartTags(existingTags, analysis.suggestedTags, 12);

      const nextCollections = [...existingCollections];
      if (createCategoryCollections && analysis.primaryCategory.id !== 'other') {
        const colId = await ensureCollection(
          analysis.primaryCategory.shortLabel,
          analysis.primaryCategory.description
        );
        if (!nextCollections.includes(colId)) {
          nextCollections.push(colId);
        }
      }

      const tagsChanged =
        nextTags.length !== existingTags.length ||
        nextTags.some((t, i) => t !== existingTags[i]);
      const colsChanged =
        nextCollections.length !== existingCollections.length ||
        nextCollections.some((c, i) => c !== existingCollections[i]);

      if (tagsChanged || colsChanged) {
        batch.update(doc.ref, {
          tags: nextTags.slice(0, 20),
          collections: nextCollections.slice(0, 20),
          updatedAt: now,
          updatedBy: session.member.uid,
          updatedByName: session.member.displayName,
        });
        batchOps += 1;
        updatedCount += 1;

        if (batchOps >= 400) {
          await batch.commit();
          batch = db.batch();
          batchOps = 0;
        }
      }
    }

    if (batchOps > 0) {
      await batch.commit();
    }

    return NextResponse.json({
      totalScanned: recipesSnap.size,
      updatedCount,
      createdCollections,
    });
  } catch (err) {
    console.error('POST /api/recipes/auto-tag error:', err);
    return NextResponse.json({ error: 'Could not auto-tag recipes right now.' }, { status: 500 });
  }
}
