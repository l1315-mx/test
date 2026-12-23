import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from './smart-tagging';
import type { ImportedRecipeDraft } from './types';

export type SocialPlatform =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'pinterest'
  | 'reddit'
  | 'x'
  | 'threads';

export interface SocialPlatformInfo {
  platform: SocialPlatform;
  label: string;
  actionLabel: string;
  videoId?: string;
  isShort?: boolean;
  embedUrl?: string;
}

export function extractYouTubeVideoId(rawUrl: string): { videoId: string; isShort: boolean } | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return { videoId: id, isShort: false };
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return { videoId: v, isShort: false };
      const shortsMatch = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/);
      if (shortsMatch) return { videoId: shortsMatch[1], isShort: true };
      const embedMatch = u.pathname.match(/^\/(?:embed|live|v)\/([A-Za-z0-9_-]{11})/);
      if (embedMatch) return { videoId: embedMatch[1], isShort: false };
    }
  } catch {
    return null;
  }
  return null;
}

export function detectSocialPlatform(rawUrl: string): SocialPlatformInfo | null {
  if (!rawUrl) return null;
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com'
  ) {
    const yt = extractYouTubeVideoId(rawUrl);
    return {
      platform: 'youtube',
      label: yt?.isShort ? 'YouTube Shorts' : 'YouTube',
      actionLabel: yt?.isShort ? 'Watch Short on YouTube' : 'Watch on YouTube',
      videoId: yt?.videoId,
      isShort: yt?.isShort,
      embedUrl: yt?.videoId ? `https://www.youtube-nocookie.com/embed/${yt.videoId}` : undefined,
    };
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    return {
      platform: 'tiktok',
      label: 'TikTok',
      actionLabel: 'Watch on TikTok',
    };
  }
  if (host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.instagram.com')) {
    const isReel = /\/reel(s)?\//i.test(u.pathname);
    return {
      platform: 'instagram',
      label: isReel ? 'Instagram Reel' : 'Instagram',
      actionLabel: isReel ? 'Watch on Instagram' : 'View on Instagram',
    };
  }
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') {
    const isVideo = host === 'fb.watch' || /\/(reel|watch|videos)\b/i.test(u.pathname);
    return {
      platform: 'facebook',
      label: 'Facebook',
      actionLabel: isVideo ? 'Watch on Facebook' : 'View on Facebook',
    };
  }
  if (host === 'pinterest.com' || host.endsWith('.pinterest.com') || host === 'pin.it') {
    return {
      platform: 'pinterest',
      label: 'Pinterest',
      actionLabel: 'View on Pinterest',
    };
  }
  if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it') {
    return {
      platform: 'reddit',
      label: 'Reddit',
      actionLabel: 'View on Reddit',
    };
  }
  if (host === 'x.com' || host === 'twitter.com' || host.endsWith('.twitter.com')) {
    return {
      platform: 'x',
      label: 'X',
      actionLabel: 'View Post on X',
    };
  }
  if (host === 'threads.net' || host === 'threads.com') {
    return {
      platform: 'threads',
      label: 'Threads',
      actionLabel: 'View on Threads',
    };
  }

  return null;
}

export function extractFirstUrlFromText(text: string): string {
  const match = text.match(/https?:\/\/[^\s<>"')]+/i);
  if (!match) return '';
  return match[0].replace(/[.,!?;:]+$/, '');
}

const IGNORED_HASHTAGS = new Set([
  'fyp',
  'foryou',
  'foryoupage',
  'viral',
  'trending',
  'reels',
  'reel',
  'shorts',
  'short',
  'tiktok',
  'tiktokfood',
  'foodtok',
  'instafood',
  'instagram',
  'explore',
  'explorepage',
  'youtube',
  'youtubeshorts',
  'recipe',
  'recipes',
  'cooking',
  'food',
  'foodie',
  'yummy',
  'delicious',
  'tasty',
  'homemade',
  'easyrecipe',
  'easyrecipes',
  'recipevideo',
  'cookingvideo',
  'foodlover',
  'chef',
]);

const PROMO_LINE_REGEX =
  /^(?:subscribe|follow\s+(?:me|us|for)|like\s+(?:&|and)\s+subscribe|hit\s+the\s+bell|link\s+in\s+bio|shop\s+(?:my|the)|amazon\s+storefront|my\s+kitchen\s+gear|affiliate|music\s*:|song\s*:|business\s+inquiries|use\s+code\b|sponsored\s+by|comment\s+["']?recipe|save\s+this\s+(?:post|video|reel)|tag\s+a\s+friend|credit\s*:|original\s+sound)/i;

const TIMESTAMP_LINE_REGEX = /^(?:\d{1,2}:)?\d{1,2}:\d{2}\s+[-–—]?\s*.+/;

const INGREDIENT_HEADER_REGEX =
  /^(?:ingredients?|what\s+you(?:'ll|\s+will)?\s+need|you(?:'ll|\s+will)?\s+need|shopping\s+list|grocery\s+list|recipe\s+ingredients?)\s*:?$/i;

const STEP_HEADER_REGEX =
  /^(?:instructions?|directions?|method|steps?|how\s+to\s+make(?:\s+it)?|preparation|to\s+make|cooking\s+instructions?|procedure)\s*:?$/i;

const SUBGROUP_HEADER_REGEX =
  /^(?:for\s+the\s+[a-z][a-z\s&/-]{1,36}|(?:sauce|marinade|glaze|dressing|topping|frosting|filling|crust|dough|batter|seasoning|spice\s+mix|garnish|serving|to\s+serve|optional)\s*:?)\s*:?$/i;

const MEASUREMENT_START_REGEX =
  /^(?:\d+(?:\s+\d+\/\d+|\/\d+|\.\d+)?(?:\s*[-–to]+\s*\d+(?:\s+\d+\/\d+|\/\d+|\.\d+)?)?|[¼½¾⅓⅔⅛⅜⅝⅞]|a\s+(?:pinch|dash|handful|splash|drizzle|few|couple)\s+of)\s+/i;

const UNIT_WORD_REGEX =
  /\b(?:cups?|tbsp\.?|tablespoons?|tsp\.?|teaspoons?|oz\.?|ounces?|lbs?\.?|pounds?|g|grams?|kg|ml|l|liters?|cloves?|cans?|jars?|sticks?|slices?|pieces?|bunches?|sprigs?|heads?|stalks?|pinch(?:es)?|dash(?:es)?|packages?|pkgs?|packets?|bags?|bottles?|blocks?|sheets?|fillets?|breasts?|thighs?|ribs?)\b/i;

const COOKING_VERB_REGEX =
  /\b(?:preheat|heat|warm|melt|whisk|mix|stir|combine|fold|beat|blend|pulse|chop|dice|mince|slice|grate|peel|toss|coat|season|marinate|bake|roast|broil|grill|sear|saut[eé]|fry|air\s*fry|simmer|boil|poach|steam|braise|cook|brown|transfer|pour|spread|top|layer|cover|uncover|reduce|remove|drain|rinse|cool|chill|refrigerate|freeze|rest|serve|garnish|drizzle|sprinkle|place|put|add|bring\s+to\s+a\s+boil|let\s+(?:it\s+)?(?:sit|rest|cool|simmer|cook))\b/i;

function stripLeadingBulletsAndEmoji(line: string): string {
  return line
    .replace(/^[\s•·▪▫▸▹▻►‣⁃◦\-–—*+✓✔✅☐☑🔴🟠🟡🟢🔵🟣⚫⚪❤️🧡💛💚💙💜⭐✨🔥🍳🥘🍲🥗🍝🥩🍗🧄🧅🧈🧂🍋🌶️🧀🥛🍞🥚🥣🥄🍽️👉📌📝]+/u, '')
    .trim();
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/#[a-z0-9_]+/gi, '')
    .replace(/\[(?:shorts?|recipe|easy|viral|asmr|4k|hd)\]/gi, '')
    .replace(/\((?:shorts?|recipe|easy|viral|asmr)\)/gi, '')
    .replace(/\s*[|•·—–]\s*(?:youtube|tiktok|instagram|facebook|pinterest|reddit|shorts).*$/i, '')
    .replace(/^[\s\-–—:|🔥✨🍳🥘🍲🥗🍝🥩🍗🍰🍪]+/u, '')
    .replace(/[\s\-–—:|]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function extractTagsFromText(text: string): string[] {
  const found: string[] = [];
  const matches = text.matchAll(/#([a-z][a-z0-9_]{1,28})/gi);
  for (const m of matches) {
    const tag = m[1].toLowerCase().replace(/_/g, '-');
    if (IGNORED_HASHTAGS.has(tag.replace(/-/g, ''))) continue;
    found.push(tag);
  }
  return Array.from(new Set(found)).slice(0, 8);
}

function parseTimeMinutes(text: string, kind: 'prep' | 'cook' | 'total'): number {
  const pattern =
    kind === 'prep'
      ? /\bprep(?:\s*time)?\s*[:\-–]?\s*(?:(\d+)\s*(?:h|hr|hrs|hours?)\s*)?(?:(\d+)\s*(?:m|min|mins|minutes?))?/i
      : kind === 'cook'
        ? /\b(?:cook|bake|roast|simmer|air\s*fry)(?:\s*time)?\s*[:\-–]?\s*(?:(\d+)\s*(?:h|hr|hrs|hours?)\s*)?(?:(\d+)\s*(?:m|min|mins|minutes?))?/i
        : /\b(?:total\s*time|ready\s*in)\s*[:\-–]?\s*(?:(\d+)\s*(?:h|hr|hrs|hours?)\s*)?(?:(\d+)\s*(?:m|min|mins|minutes?))?/i;

  const match = text.match(pattern);
  if (!match || (!match[1] && !match[2])) return 0;
  const hrs = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  return Math.min(1440, hrs * 60 + mins);
}

function parseServingsFromText(text: string): { servings: number; servingsLabel: string } {
  const m =
    text.match(/\b(?:serves?|servings?|yield|makes?)\s*[:\-–]?\s*(\d{1,3})(?:\s*[-–to]+\s*\d{1,3})?\s*([a-z]{3,20})?/i) ||
    text.match(/\b(\d{1,2})\s+(servings?|portions?|cookies|muffins|tacos|sandwiches|pancakes|cups|bowls)\b/i);

  if (!m) return { servings: 4, servingsLabel: 'servings' };
  const count = Math.min(100, Math.max(1, Number(m[1])));
  const rawLabel = (m[2] || '').toLowerCase();
  const stopLabels = new Set(['minutes', 'minute', 'mins', 'min', 'hours', 'hour', 'hrs', 'hr', 'seconds', 'degrees', 'ingredients', 'steps', 'with', 'and', 'for', 'the', 'to', 'in', 'of']);
  const servingsLabel = rawLabel && !stopLabels.has(rawLabel) ? rawLabel : 'servings';
  return { servings: count, servingsLabel };
}

function isLikelyIngredientLine(cleanLine: string): boolean {
  if (!cleanLine || cleanLine.length > 130) return false;
  if (cleanLine.endsWith('?') || cleanLine.endsWith('!')) return false;

  // Numbered steps like "1. Preheat oven to 400F..." are steps, not ingredients
  if (/^\d+[.)]\s+/.test(cleanLine) && COOKING_VERB_REGEX.test(cleanLine)) {
    return false;
  }

  // Starts with a numeric quantity or fraction
  if (MEASUREMENT_START_REGEX.test(cleanLine)) {
    // Exclude oven temps / durations like "400 degrees for 20 minutes" or "10 minutes"
    if (/^\d+\s*(?:°|degrees?|f\b|c\b|min|mins|minutes?|hrs?|hours?|sec)/i.test(cleanLine)) {
      return false;
    }
    // Exclude numbered steps like "1. Mix the flour..."
    if (/^\d+[.)]\s+[A-Z]/.test(cleanLine) && cleanLine.length > 45) {
      return false;
    }
    return true;
  }

  // Contains a clear cooking unit and is reasonably short
  if (UNIT_WORD_REGEX.test(cleanLine) && cleanLine.length <= 85 && !COOKING_VERB_REGEX.test(cleanLine)) {
    return true;
  }

  // Short seasoning / pantry lines like "Salt and pepper to taste", "Olive oil for drizzling"
  if (
    cleanLine.length <= 60 &&
    /\b(?:to\s+taste|for\s+(?:serving|garnish|drizzling|frying|greasing|brushing|topping)|as\s+needed|optional)\b/i.test(
      cleanLine
    ) &&
    !COOKING_VERB_REGEX.test(cleanLine)
  ) {
    return true;
  }

  return false;
}

function isLikelyStepLine(cleanLine: string): boolean {
  if (!cleanLine || cleanLine.length < 14) return false;
  if (/^(?:step\s*\d+|\d+[.)])\s+/i.test(cleanLine)) return true;
  if (COOKING_VERB_REGEX.test(cleanLine) && cleanLine.length >= 22) return true;
  return false;
}

function cleanStepLine(raw: string): string {
  return stripLeadingBulletsAndEmoji(raw)
    .replace(/^(?:step\s*\d+\s*[:.)\-–]?\s*|\d+[.)]\s+)/i, '')
    .trim();
}

function parseTranscriptIntoRecipe(transcript: string): { ingredients: string[]; steps: string[] } {
  const cleaned = transcript
    .replace(/\[(?:music|applause|laughter|inaudible)\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return { ingredients: [], steps: [] };

  // Split into sentences or ~140-char clauses if unpunctuated auto-captions
  let chunks: string[] = [];
  if (/[.!?]\s+/.test(cleaned)) {
    chunks = cleaned
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);
  } else {
    const words = cleaned.split(/\s+/);
    let buf: string[] = [];
    for (const w of words) {
      buf.push(w);
      if (buf.length >= 22) {
        chunks.push(buf.join(' '));
        buf = [];
      }
    }
    if (buf.length > 0) chunks.push(buf.join(' '));
  }

  const ingredients: string[] = [];
  const seenIng = new Set<string>();
  const steps: string[] = [];

  // Pull spoken measurement phrases like "2 cups of flour", "1 tablespoon olive oil"
  const spokenIngPattern =
    /\b(\d+(?:\s+\d+\/\d+|\/\d+|\.\d+)?|one|two|three|four|five|six|half(?:\s+a)?|quarter)\s+(cups?|tablespoons?|tbsp|teaspoons?|tsp|ounces?|oz|pounds?|lbs?|grams?|cloves?|cans?|sticks?|pinch(?:es)?|dash(?:es)?)\s+(?:of\s+)?([a-z][a-z\s-]{2,28}?)(?=\s*(?:,|and\b|into\b|in\b|to\b|with\b|then\b|until\b|for\b|[.!?]|$))/gi;

  for (const m of cleaned.matchAll(spokenIngPattern)) {
    const qtyWord = m[1].toLowerCase();
    const numMap: Record<string, string> = {
      one: '1',
      two: '2',
      three: '3',
      four: '4',
      five: '5',
      six: '6',
      half: '1/2',
      'half a': '1/2',
      quarter: '1/4',
    };
    const qty = numMap[qtyWord] || m[1];
    const unit = m[2];
    const item = m[3].trim();
    if (item.length < 2) continue;
    const entry = `${qty} ${unit} ${item}`;
    const key = entry.toLowerCase();
    if (!seenIng.has(key)) {
      seenIng.add(key);
      ingredients.push(entry);
    }
  }

  // Keep cooking-action sentences as steps (skip channel intro/outro chatter)
  for (const chunk of chunks) {
    if (PROMO_LINE_REGEX.test(chunk)) continue;
    if (COOKING_VERB_REGEX.test(chunk) || /\d+\s*(?:°|degrees?|minutes?|mins?)/i.test(chunk)) {
      const normalized = chunk.charAt(0).toUpperCase() + chunk.slice(1);
      steps.push(normalized);
      if (steps.length >= 20) break;
    }
  }

  return { ingredients: ingredients.slice(0, 35), steps };
}

export interface SocialTextParseInput {
  text: string;
  titleHint?: string;
  authorHint?: string;
  sourceUrl?: string;
  heroImageUrl?: string;
  platformLabel?: string;
  usedTranscript?: boolean;
}

export function parseRecipeFromSocialText(input: SocialTextParseInput): ImportedRecipeDraft {
  const rawText = (input.text || '').replace(/\r\n?/g, '\n').trim();
  const platformInfo = input.sourceUrl ? detectSocialPlatform(input.sourceUrl) : null;
  const platformLabel = input.platformLabel || platformInfo?.label || '';

  const tags = extractTagsFromText(`${input.titleHint || ''}\n${rawText}`);
  const prepMinutes = parseTimeMinutes(rawText, 'prep');
  const cookMinutes = parseTimeMinutes(rawText, 'cook');
  const totalMinutes = parseTimeMinutes(rawText, 'total');
  const { servings, servingsLabel } = parseServingsFromText(rawText);

  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let mode: 'preamble' | 'ingredients' | 'steps' = 'preamble';
  const preambleLines: string[] = [];
  const ingredientLines: string[] = [];
  const stepLines: string[] = [];

  for (const rawLine of lines) {
    // Strip pure hashtag lines
    const withoutHashtags = rawLine.replace(/#[a-z0-9_]+/gi, '').trim();
    if (!withoutHashtags) continue;

    // Skip promo / URL / chapter timestamp lines
    if (PROMO_LINE_REGEX.test(withoutHashtags)) continue;
    if (/^https?:\/\/\S+$/i.test(withoutHashtags)) continue;
    if (TIMESTAMP_LINE_REGEX.test(withoutHashtags)) continue;

    const clean = stripLeadingBulletsAndEmoji(withoutHashtags);
    if (!clean) continue;

    // Explicit section switchers
    if (INGREDIENT_HEADER_REGEX.test(clean)) {
      mode = 'ingredients';
      continue;
    }
    if (STEP_HEADER_REGEX.test(clean)) {
      mode = 'steps';
      continue;
    }

    // Inline "Ingredients: 1 cup flour, 2 eggs" or "Directions: Mix well..."
    const inlineIng = clean.match(/^(?:ingredients?|what\s+you(?:'ll|\s+will)?\s+need)\s*[:\-–]\s*(.+)$/i);
    if (inlineIng) {
      mode = 'ingredients';
      const parts = inlineIng[1].split(/\s*[•|,;]\s*/).filter(Boolean);
      parts.forEach((p) => ingredientLines.push(p.trim()));
      continue;
    }
    const inlineStep = clean.match(/^(?:instructions?|directions?|method|steps?)\s*[:\-–]\s*(.+)$/i);
    if (inlineStep) {
      mode = 'steps';
      stepLines.push(cleanStepLine(inlineStep[1]));
      continue;
    }

    if (mode === 'ingredients') {
      // Check if it looks like a subgroup header ("For the sauce:")
      if (SUBGROUP_HEADER_REGEX.test(clean)) {
        const heading = clean.endsWith(':') ? clean : `${clean}:`;
        ingredientLines.push(heading);
        continue;
      }
      // If we hit an obvious numbered multi-sentence step, switch to steps automatically
      if (/^(?:step\s*1|\d+[.)])\s+/i.test(clean) && COOKING_VERB_REGEX.test(clean) && clean.length > 35) {
        mode = 'steps';
        stepLines.push(cleanStepLine(clean));
        continue;
      }
      // Stop ingredients if a long paragraph with cooking verbs appears
      if (clean.length > 110 && COOKING_VERB_REGEX.test(clean) && !MEASUREMENT_START_REGEX.test(clean)) {
        mode = 'steps';
        stepLines.push(cleanStepLine(clean));
        continue;
      }
      ingredientLines.push(clean);
      continue;
    }

    if (mode === 'steps') {
      const cleanedStep = cleanStepLine(clean);
      if (cleanedStep.length >= 6) {
        stepLines.push(cleanedStep);
      }
      continue;
    }

    // Preamble / unstructured caption classification
    if (SUBGROUP_HEADER_REGEX.test(clean)) {
      mode = 'ingredients';
      ingredientLines.push(clean.endsWith(':') ? clean : `${clean}:`);
      continue;
    }

    if (isLikelyIngredientLine(clean)) {
      ingredientLines.push(clean);
    } else if (isLikelyStepLine(clean)) {
      stepLines.push(cleanStepLine(clean));
    } else {
      preambleLines.push(clean);
    }
  }

  // If this looks like a single-block spoken video transcript (no line breaks, sparse parsing)
  let finalIngredients = ingredientLines;
  let finalSteps = stepLines;
  if (input.usedTranscript && finalIngredients.length === 0 && finalSteps.length <= 1) {
    const parsedTranscript = parseTranscriptIntoRecipe(rawText);
    if (parsedTranscript.ingredients.length > 0) finalIngredients = parsedTranscript.ingredients;
    if (parsedTranscript.steps.length > 0) finalSteps = parsedTranscript.steps;
  }

  // Infer title
  let title = cleanTitle(input.titleHint || '');
  if (!title && preambleLines.length > 0) {
    // Prefer the first short punchy preamble line as the title
    const candidate = preambleLines.find((l) => l.length >= 4 && l.length <= 100) || preambleLines[0];
    title = cleanTitle(candidate);
  }

  // Build concise summary from remaining preamble lines
  const summaryLines = preambleLines.filter((l) => cleanTitle(l) !== title && l.length <= 220);
  const summary = summaryLines.slice(0, 2).join(' ').slice(0, 320);

  // Format creator / source attribution
  let sourceName = '';
  const cleanAuthor = (input.authorHint || '').trim();
  if (cleanAuthor && platformLabel) {
    sourceName = cleanAuthor.toLowerCase().includes(platformLabel.toLowerCase())
      ? cleanAuthor
      : `${cleanAuthor} (${platformLabel})`;
  } else if (cleanAuthor) {
    sourceName = cleanAuthor;
  } else if (platformLabel) {
    sourceName = platformLabel;
  } else if (input.sourceUrl) {
    try {
      sourceName = new URL(input.sourceUrl).hostname.replace(/^www\./i, '');
    } catch {
      sourceName = 'Social Media';
    }
  } else {
    sourceName = 'Social Media';
  }

  // Derive fallback prep/cook times if only total time was found
  const resolvedPrep = prepMinutes || (totalMinutes > 0 && !cookMinutes ? Math.min(15, Math.round(totalMinutes * 0.35)) : 15);
  const resolvedCook = cookMinutes || (totalMinutes > 0 && !cookMinutes ? Math.max(5, totalMinutes - resolvedPrep) : 30);

  // Clean trailing subgroup headers with no ingredients after them
  while (finalIngredients.length > 0 && finalIngredients[finalIngredients.length - 1].endsWith(':')) {
    finalIngredients.pop();
  }

  let warning: string | undefined;
  if (input.usedTranscript) {
    warning =
      finalIngredients.length > 0 || finalSteps.length > 0
        ? 'Extracted from the video captions/transcript — double-check measurements and steps before saving.'
        : 'Video description had no written recipe, and auto-captions were sparse. Review and fill in ingredients or steps below.';
  } else if (finalIngredients.length === 0 && finalSteps.length === 0) {
    warning =
      'We saved the post link and title, but could not find a written recipe inside the post text. Paste the caption or pinned comment to extract automatically, or fill in the card below.';
  } else if (finalIngredients.length === 0) {
    warning = 'Extracted steps from the post — add or verify the ingredients list below.';
  } else if (finalSteps.length === 0) {
    warning = 'Extracted ingredients from the post — add or verify the directions below.';
  }

  const ingredientsJoined = finalIngredients.slice(0, 120).join('\n');
  const resolvedSteps = finalSteps.length > 0 ? finalSteps.slice(0, 80) : [''];
  const smartTags = analyzeRecipeForTagsAndGroup({
    title,
    summary,
    ingredientsText: ingredientsJoined,
    steps: resolvedSteps,
    tags,
    prepMinutes: resolvedPrep,
    cookMinutes: resolvedCook,
  }).suggestedTags;

  return {
    title,
    summary,
    sourceName: sourceName.slice(0, 100),
    sourceUrl: (input.sourceUrl || '').trim().slice(0, 500),
    prepMinutes: resolvedPrep,
    cookMinutes: resolvedCook,
    servings,
    servingsLabel,
    ingredientsText: ingredientsJoined,
    steps: resolvedSteps,
    tags: mergeSmartTags(tags, smartTags, 10),
    heroImageUrl: (input.heroImageUrl || '').trim(),
    warning,
  };
}
