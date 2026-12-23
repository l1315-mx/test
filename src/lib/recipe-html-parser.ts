import * as cheerio from 'cheerio';
import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from './smart-tagging';
import type { ImportedRecipeDraft } from './types';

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
  const hm = trimmed.match(
    /\b(?:(\d+)\s*(?:hours?|hrs?|h)\b)?\s*(?:(\d+)\s*(?:minutes?|mins?|m)\b)?/i
  );
  if (hm && (hm[1] || hm[2])) {
    return Math.min(2880, Number(hm[1] || 0) * 60 + Number(hm[2] || 0));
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

function extractAuthorName(authorField: unknown, fallback: string): string {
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
  return fallback;
}

function extractStepsFromJsonLd(instructionsField: unknown): string[] {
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
  const labelText = raw.replace(/\d+/g, '').replace(/[-–,:]/g, '').trim().slice(0, 40);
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

function resolveOptionalHttpUrl(raw: string, baseUrl?: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed.slice(0, 1000);
  }
  if (baseUrl) {
    try {
      const resolved = new URL(trimmed, baseUrl).toString();
      if (resolved.startsWith('https://') || resolved.startsWith('http://')) {
        return resolved.slice(0, 1000);
      }
    } catch {
      // Ignore invalid relative URLs
    }
  }
  return '';
}

function collectListItems($: cheerio.CheerioAPI, selector: string): string[] {
  const out: string[] = [];
  $(selector).each((_, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text && text.length >= 2) out.push(text);
  });
  return Array.from(new Set(out));
}

function collectSectionListAfterHeading(
  $: cheerio.CheerioAPI,
  headingPattern: RegExp
): string[] {
  const items: string[] = [];
  $('h1, h2, h3, h4, h5, strong, p, dt').each((_, el) => {
    if (items.length > 0) return;
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text.length > 50 || !headingPattern.test(text)) return;

    // Look at immediate following siblings for ul/ol or paragraphs
    let cursor = $(el).next();
    let scanned = 0;
    while (cursor.length > 0 && scanned < 6) {
      const tag = (cursor.prop('tagName') || '').toLowerCase();
      if (/^h[1-5]$/.test(tag)) break;

      const listEls = cursor.is('ul, ol') ? cursor.find('li') : cursor.find('ul li, ol li');
      if (listEls.length > 0) {
        listEls.each((__, li) => {
          const line = $(li).text().replace(/\s+/g, ' ').trim();
          if (line) items.push(line);
        });
        break;
      }

      if (tag === 'p') {
        const pText = cursor.text().replace(/\s+/g, ' ').trim();
        if (pText.length >= 4) items.push(pText);
      }
      cursor = cursor.next();
      scanned += 1;
    }

    // If heading was inside a wrapper div, also check parent's next sibling
    if (items.length === 0) {
      const parentNext = $(el).parent().next();
      const parentList = parentNext.is('ul, ol')
        ? parentNext.find('li')
        : parentNext.find('ul li, ol li');
      if (parentList.length > 0) {
        parentList.each((__, li) => {
          const line = $(li).text().replace(/\s+/g, ' ').trim();
          if (line) items.push(line);
        });
      }
    }
  });
  return items;
}

export function parseRecipeFromHtml(
  html: string,
  options?: { sourceUrl?: string; fileName?: string }
): ImportedRecipeDraft {
  const $ = cheerio.load(html);

  const canonicalHref =
    $('link[rel="canonical"]').attr('href') ||
    $('meta[property="og:url"]').attr('content') ||
    '';
  const effectiveSourceUrl = (
    options?.sourceUrl ||
    (/^https?:\/\//i.test(canonicalHref.trim()) ? canonicalHref.trim() : '')
  )
    .trim()
    .slice(0, 500);

  let hostFallback = '';
  if (effectiveSourceUrl) {
    try {
      hostFallback = new URL(effectiveSourceUrl).hostname.replace(/^www\./i, '');
    } catch {
      hostFallback = '';
    }
  }
  const fileFallback = options?.fileName
    ? options.fileName.replace(/\.html?$/i, '').replace(/[_-]+/g, ' ').trim()
    : '';
  const defaultSourceName = (hostFallback || 'Imported HTML').slice(0, 100);

  // 1. JSON-LD (schema.org/Recipe)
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

  if (recipeNode) {
    const rec = recipeNode as Record<string, unknown>;
    const rawIngredients = Array.isArray(rec.recipeIngredient)
      ? rec.recipeIngredient
          .map((i) => (typeof i === 'string' ? decodeText(i) : ''))
          .filter(Boolean)
      : [];

    const steps = extractStepsFromJsonLd(rec.recipeInstructions);
    const yieldInfo = extractYield(rec.recipeYield);
    const prepMinutes = parseIsoDurationMinutes(rec.prepTime);
    const cookMinutes =
      parseIsoDurationMinutes(rec.cookTime) ||
      Math.max(0, parseIsoDurationMinutes(rec.totalTime) - prepMinutes);

    const heroUrl = resolveOptionalHttpUrl(extractImageUrl(rec.image), effectiveSourceUrl);
    const jsonTitle = decodeText(String(rec.name || fileFallback)).slice(0, 140);
    const jsonSummary = decodeText(String(rec.description || '')).slice(0, 400);
    const jsonIngredients = rawIngredients.join('\n').slice(0, 12000);
    const jsonSteps = steps.length > 0 ? steps : [''];
    const rawTags = extractTags(rec);
    const smartJsonTags = analyzeRecipeForTagsAndGroup({
      title: jsonTitle,
      summary: jsonSummary,
      ingredientsText: jsonIngredients,
      steps: jsonSteps,
      tags: rawTags,
      prepMinutes,
      cookMinutes,
    }).suggestedTags;

    return {
      title: jsonTitle,
      summary: jsonSummary,
      sourceName: extractAuthorName(rec.author, defaultSourceName).slice(0, 100),
      sourceUrl: effectiveSourceUrl,
      prepMinutes,
      cookMinutes,
      servings: yieldInfo.servings,
      servingsLabel: yieldInfo.label,
      ingredientsText: jsonIngredients,
      steps: jsonSteps,
      tags: mergeSmartTags(rawTags, smartJsonTags, 10),
      heroImageUrl: heroUrl,
    };
  }

  // 2. Schema.org Microdata (itemprop)
  const microIngredients = collectListItems(
    $,
    '[itemprop="recipeIngredient"], [itemprop="ingredients"]'
  );
  const microSteps = collectListItems($, '[itemprop="recipeInstructions"] li');
  const microStepsAlt =
    microSteps.length > 0
      ? microSteps
      : collectListItems($, '[itemprop="recipeInstructions"]');

  if (microIngredients.length > 0 || microStepsAlt.length > 0) {
    const mTitle =
      $('[itemtype*="Recipe"] [itemprop="name"]').first().text().trim() ||
      $('[itemprop="name"]').first().text().trim() ||
      $('h1').first().text().trim() ||
      $('title').first().text().trim() ||
      fileFallback;
    const mSummary =
      $('[itemtype*="Recipe"] [itemprop="description"]').first().text().trim() ||
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      '';
    const mAuthor =
      $('[itemprop="author"]').first().text().trim() || defaultSourceName;
    const mPrep = parseIsoDurationMinutes(
      $('[itemprop="prepTime"]').first().attr('datetime') ||
        $('[itemprop="prepTime"]').first().attr('content') ||
        $('[itemprop="prepTime"]').first().text()
    );
    const mCook = parseIsoDurationMinutes(
      $('[itemprop="cookTime"]').first().attr('datetime') ||
        $('[itemprop="cookTime"]').first().attr('content') ||
        $('[itemprop="cookTime"]').first().text()
    );
    const mYield = extractYield(
      $('[itemprop="recipeYield"]').first().attr('content') ||
        $('[itemprop="recipeYield"]').first().text()
    );
    const mImg = resolveOptionalHttpUrl(
      $('[itemtype*="Recipe"] [itemprop="image"]').first().attr('src') ||
        $('[itemtype*="Recipe"] [itemprop="image"]').first().attr('content') ||
        $('meta[property="og:image"]').attr('content') ||
        '',
      effectiveSourceUrl
    );

    const flatSteps = microStepsAlt
      .flatMap((s) => s.split(/\n+/))
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 80);

    const cleanMTitle = decodeText(mTitle).slice(0, 140);
    const cleanMSummary = decodeText(mSummary).slice(0, 400);
    const microIngJoined = microIngredients.join('\n').slice(0, 12000);
    const microStepsFinal = flatSteps.length > 0 ? flatSteps : [''];
    const microSmartTags = analyzeRecipeForTagsAndGroup({
      title: cleanMTitle,
      summary: cleanMSummary,
      ingredientsText: microIngJoined,
      steps: microStepsFinal,
      prepMinutes: mPrep,
      cookMinutes: mCook,
    }).suggestedTags;

    return {
      title: cleanMTitle,
      summary: cleanMSummary,
      sourceName: decodeText(mAuthor).slice(0, 100),
      sourceUrl: effectiveSourceUrl,
      prepMinutes: mPrep,
      cookMinutes: mCook,
      servings: mYield.servings,
      servingsLabel: mYield.label,
      ingredientsText: microIngJoined,
      steps: microStepsFinal,
      tags: microSmartTags,
      heroImageUrl: mImg,
    };
  }

  // 3. Semantic & Heuristic HTML Fallback (plain HTML files, Paprika/cookbook exports, saved blogs)
  $('script, style, nav, footer, header, aside, noscript').remove();

  const headingTitle =
    $('h1').first().text().trim() ||
    $('meta[property="og:title"]').attr('content') ||
    $('title').first().text().trim() ||
    fileFallback;
  const metaDesc =
    $('meta[property="og:description"]').attr('content') ||
    $('meta[name="description"]').attr('content') ||
    '';
  const ogImg = resolveOptionalHttpUrl(
    $('meta[property="og:image"]').attr('content') || $('img').first().attr('src') || '',
    effectiveSourceUrl
  );

  let heuristicIngredients = collectSectionListAfterHeading($, /^ingredients?\b/i);
  if (heuristicIngredients.length === 0) {
    heuristicIngredients = collectListItems(
      $,
      '[class*="ingredient" i] li, [id*="ingredient" i] li, .ingredients li'
    );
  }
  if (heuristicIngredients.length === 0) {
    heuristicIngredients = collectListItems(
      $,
      '[class*="ingredient" i] p, [id*="ingredient" i] p, [class*="ingredient" i] .line'
    );
  }
  if (heuristicIngredients.length === 0) {
    // Fallback to the first unordered list in a plain recipe HTML snippet
    const firstUl = $('ul').first().find('li');
    if (firstUl.length >= 2) {
      firstUl.each((_, li) => {
        const line = $(li).text().replace(/\s+/g, ' ').trim();
        if (line) heuristicIngredients.push(line);
      });
    }
  }

  let heuristicSteps = collectSectionListAfterHeading(
    $,
    /^(instructions?|directions?|preparation|method|steps?)\b/i
  );
  if (heuristicSteps.length === 0) {
    heuristicSteps = collectListItems(
      $,
      '[class*="instruction" i] li, [class*="direction" i] li, [class*="method" i] li, [id*="instruction" i] li, [id*="direction" i] li'
    );
  }
  if (heuristicSteps.length === 0) {
    heuristicSteps = collectListItems(
      $,
      '[class*="instruction" i] p, [class*="direction" i] p, [class*="method" i] p, [id*="instruction" i] p, [id*="direction" i] p, [class*="direction" i] .line'
    );
  }
  if (heuristicSteps.length === 0) {
    const firstOl = $('ol').first().find('li');
    if (firstOl.length >= 1) {
      firstOl.each((_, li) => {
        const line = $(li).text().replace(/\s+/g, ' ').trim();
        if (line) heuristicSteps.push(line);
      });
    }
  }

  const foundAnyStructuredContent =
    heuristicIngredients.length > 0 || heuristicSteps.length > 0;

  const cleanTitle = decodeText(headingTitle).slice(0, 140);
  const cleanSummary = decodeText(metaDesc).slice(0, 400);
  const ingredientsJoined = heuristicIngredients.join('\n').slice(0, 12000);
  const resolvedSteps = heuristicSteps.length > 0 ? heuristicSteps.slice(0, 80) : [''];
  const smartTags = analyzeRecipeForTagsAndGroup({
    title: cleanTitle,
    summary: cleanSummary,
    ingredientsText: ingredientsJoined,
    steps: resolvedSteps,
    prepMinutes: 15,
    cookMinutes: 30,
  }).suggestedTags;

  return {
    title: cleanTitle,
    summary: cleanSummary,
    sourceName: defaultSourceName,
    sourceUrl: effectiveSourceUrl,
    prepMinutes: 15,
    cookMinutes: 30,
    servings: 4,
    servingsLabel: 'servings',
    ingredientsText: ingredientsJoined,
    steps: resolvedSteps,
    tags: smartTags,
    heroImageUrl: ogImg,
    warning: foundAnyStructuredContent
      ? 'Extracted from HTML structure—double-check the ingredients, steps, and times before saving.'
      : 'No structured recipe sections were detected in that HTML. We filled in what we found—paste or edit the ingredients and steps below.',
  };
}
