import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { getAdminDb, verifyRequestUser } from '@/lib/firebase-admin';
import type { ImportedRecipeDraft } from '@/lib/types';

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

function parseIsoDurationMinutes(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.round(val));
  if (typeof val !== 'string') return 0;
  const trimmed = val.trim();
  const iso = trimmed.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (iso) {
    const days = Number(iso[1] || 0);
    const hours = Number(iso[2] || 0);
    const mins = Number(iso[3] || 0);
    const secs = Number(iso[4] || 0);
    return Math.min(2880, days * 1440 + hours * 60 + mins + (secs >= 30 ? 1 : 0));
  }
  const num = parseInt(trimmed, 10);
  return Number.isFinite(num) && num > 0 ? Math.min(2880, num) : 0;
}

function decodeText(raw: string): string {
  return cheerio.load(`<span>${raw}</span>`).text().replace(/\s+/g, ' ').trim();
}

function extractImageUrl(imageField: unknown): string {
  if (typeof imageField === 'string') return imageField.trim();
  if (Array.isArray(imageField)) {
    for (const item of imageField) {
      const found = extractImageUrl(item);
      if (found) return found;
    }
  }
  if (imageField && typeof imageField === 'object') {
    const obj = imageField as Record<string, unknown>;
    if (typeof obj.url === 'string') return obj.url.trim();
    if (typeof obj['@id'] === 'string') return obj['@id'].trim();
  }
  return '';
}

function extractAuthorName(authorField: unknown, fallbackHost: string): string {
  if (typeof authorField === 'string' && authorField.trim()) return decodeText(authorField);
  if (Array.isArray(authorField)) {
    for (const item of authorField) {
      const found = extractAuthorName(item, '');
      if (found) return found;
    }
  }
  if (authorField && typeof authorField === 'object') {
    const obj = authorField as Record<string, unknown>;
    if (typeof obj.name === 'string' && obj.name.trim()) return decodeText(obj.name);
  }
  return fallbackHost.replace(/^www\./i, '');
}

function extractSteps(instructionsField: unknown): string[] {
  const steps: string[] = [];
  const visit = (node: unknown) => {
    if (!node) return;
    if (typeof node === 'string') {
      const cleaned = decodeText(node);
      if (cleaned) {
        for (const part of cleaned.split(/\n+/)) {
          const t = part.trim();
          if (t) steps.push(t);
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (typeof obj.text === 'string' && obj.text.trim()) {
        steps.push(decodeText(obj.text));
      } else if (Array.isArray(obj.itemListElement)) {
        obj.itemListElement.forEach(visit);
      } else if (typeof obj.name === 'string' && obj.name.trim()) {
        steps.push(decodeText(obj.name));
      }
    }
  };
  visit(instructionsField);
  return steps.slice(0, 80);
}

function extractYield(yieldField: unknown): { servings: number; label: string } {
  const raw = Array.isArray(yieldField) ? String(yieldField[0] || '') : String(yieldField || '');
  const match = raw.match(/(\d+)/);
  const servings = match ? Math.min(100, Math.max(1, Number(match[1]))) : 4;
  const labelText = raw.replace(/\d+/g, '').replace(/[-–,]/g, '').trim().slice(0, 40);
  return { servings, label: labelText || 'servings' };
}

function extractTags(recipe: Record<string, unknown>): string[] {
  const raw: string[] = [];
  const collect = (val: unknown) => {
    if (typeof val === 'string') {
      val.split(',').forEach((s) => raw.push(s.trim().toLowerCase()));
    } else if (Array.isArray(val)) {
      val.forEach(collect);
    }
  };
  collect(recipe.recipeCategory);
  collect(recipe.recipeCuisine);
  collect(recipe.keywords);
  return Array.from(new Set(raw.filter((t) => t.length >= 2 && t.length <= 30))).slice(0, 8);
}

function findRecipeJsonLd(node: unknown): Record<string, unknown> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeJsonLd(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const typeField = obj['@type'];
    const isRecipe =
      typeField === 'Recipe' ||
      (Array.isArray(typeField) && typeField.includes('Recipe'));
    if (isRecipe) return obj;
    if (obj['@graph']) {
      const found = findRecipeJsonLd(obj['@graph']);
      if (found) return found;
    }
  }
  return null;
}

export async function POST(request: Request) {
  const user = await verifyRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const db = getAdminDb();
  const memberSnap = await db.collection('familyMembers').doc(user.uid).get();
  if (!memberSnap.exists) {
    return NextResponse.json({ error: 'Family membership required.' }, { status: 403 });
  }

  let parsedUrl: URL;
  try {
    const body = (await request.json()) as { url?: string };
    const rawUrl = (body.url || '').trim();
    parsedUrl = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Only http and https URLs are supported.');
    }
    if (isBlockedHostname(parsedUrl.hostname)) {
      return NextResponse.json({ error: 'Invalid recipe URL.' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: 'Please enter a valid recipe URL.' }, { status: 400 });
  }

  const fallbackDraft = (warning: string): ImportedRecipeDraft => ({
    title: '',
    summary: '',
    sourceName: parsedUrl.hostname.replace(/^www\./i, ''),
    sourceUrl: parsedUrl.toString(),
    prepMinutes: 15,
    cookMinutes: 30,
    servings: 4,
    servingsLabel: 'servings',
    ingredientsText: '',
    steps: [''],
    tags: [],
    heroImageUrl: '',
    warning,
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; FamilyTableCookbook/1.0; +https://familytable.local)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(
        fallbackDraft(
          `The website returned status ${res.status}. The source link has been saved so you can paste the ingredients and steps below.`
        )
      );
    }

    const html = await res.text();
    const $ = cheerio.load(html);

    let recipeNode: Record<string, unknown> | null = null;
    $('script[type="application/ld+json"]').each((_, el) => {
      if (recipeNode) return;
      const content = $(el).html();
      if (!content) return;
      try {
        const parsed = JSON.parse(content);
        const found = findRecipeJsonLd(parsed);
        if (found) recipeNode = found;
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    });

    if (!recipeNode) {
      const ogTitle =
        $('meta[property="og:title"]').attr('content') || $('title').first().text() || '';
      const ogDesc =
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        '';
      const ogImage = $('meta[property="og:image"]').attr('content') || '';

      return NextResponse.json({
        ...fallbackDraft(
          'No structured recipe data was found on that page. We filled in the title and source link—paste the ingredients and steps to finish.'
        ),
        title: decodeText(ogTitle).slice(0, 140),
        summary: decodeText(ogDesc).slice(0, 400),
        heroImageUrl: ogImage.startsWith('http') ? ogImage.slice(0, 1000) : '',
      });
    }

    const rec = recipeNode as Record<string, unknown>;
    const rawIngredients = Array.isArray(rec.recipeIngredient)
      ? rec.recipeIngredient
          .map((i) => (typeof i === 'string' ? decodeText(i) : ''))
          .filter(Boolean)
      : [];

    const steps = extractSteps(rec.recipeInstructions);
    const yieldInfo = extractYield(rec.recipeYield);
    const prepMinutes = parseIsoDurationMinutes(rec.prepTime);
    const cookMinutes =
      parseIsoDurationMinutes(rec.cookTime) ||
      Math.max(0, parseIsoDurationMinutes(rec.totalTime) - prepMinutes);

    const heroUrl = extractImageUrl(rec.image);
    const draft: ImportedRecipeDraft = {
      title: decodeText(String(rec.name || '')).slice(0, 140),
      summary: decodeText(String(rec.description || '')).slice(0, 400),
      sourceName: extractAuthorName(rec.author, parsedUrl.hostname).slice(0, 100),
      sourceUrl: parsedUrl.toString().slice(0, 500),
      prepMinutes,
      cookMinutes,
      servings: yieldInfo.servings,
      servingsLabel: yieldInfo.label,
      ingredientsText: rawIngredients.join('\n').slice(0, 12000),
      steps: steps.length > 0 ? steps : [''],
      tags: extractTags(rec),
      heroImageUrl: heroUrl.startsWith('http') ? heroUrl.slice(0, 1000) : '',
    };

    return NextResponse.json(draft);
  } catch (err) {
    console.error('URL import error:', err);
    return NextResponse.json(
      fallbackDraft(
        'Could not automatically fetch that website (it may block automated readers). The source URL is saved—just paste the recipe details below.'
      )
    );
  }
}
