import { formatScaledIngredient, parseIngredientsText } from './ingredients';
import { parseStepTimers } from './timers';
import type { ParsedIngredientLine } from './types';

export interface StepSegment {
  type: 'text' | 'timer' | 'ingredient';
  text: string;
  // Timer fields
  seconds?: number;
  label?: string;
  // Inline ingredient fields
  amountLabel?: string;
  fullIngredient?: string;
  ingredientIndex?: number;
}

interface IndexedIngredient {
  lineIndex: number;
  amountLabel: string;
  fullIngredient: string;
  phrases: string[]; // Specific multi-word or exact phrases (highest priority)
  headNouns: string[]; // Shorter fallback nouns (used only if unique across recipe)
}

const MEASUREMENT_UNITS = new Set([
  'tsp', 'tsps', 'teaspoon', 'teaspoons',
  'tbsp', 'tbsps', 'tablespoon', 'tablespoons', 'tbs',
  'c', 'cup', 'cups',
  'oz', 'ounce', 'ounces',
  'lb', 'lbs', 'pound', 'pounds',
  'g', 'gram', 'grams',
  'kg', 'kilogram', 'kilograms',
  'ml', 'milliliter', 'milliliters',
  'l', 'liter', 'liters',
  'pt', 'pint', 'pints',
  'qt', 'quart', 'quarts',
  'gal', 'gallon', 'gallons',
  'pinch', 'pinches', 'dash', 'dashes',
  'clove', 'cloves', 'sprig', 'sprigs',
  'bunch', 'bunches', 'can', 'cans',
  'jar', 'jars', 'package', 'packages', 'pkg',
  'stick', 'sticks', 'slice', 'slices',
  'head', 'heads', 'stalk', 'stalks',
  'fillet', 'fillets', 'piece', 'pieces',
  'handful', 'handfuls', 'sheet', 'sheets',
  'inch', 'inches', 'small', 'medium', 'large', 'extra-large',
]);

// Words to strip when deriving searchable ingredient names
const STRIP_DESCRIPTORS = new Set([
  'fresh', 'freshly', 'dried', 'frozen', 'canned', 'cooked', 'raw', 'uncooked',
  'chopped', 'finely', 'coarsely', 'roughly', 'diced', 'minced', 'sliced',
  'thinly', 'thickly', 'grated', 'shredded', 'crushed', 'ground', 'whole',
  'melted', 'softened', 'chilled', 'cold', 'warm', 'hot', 'room', 'temperature',
  'unsalted', 'salted', 'kosher', 'sea', 'flaky', 'fine', 'coarse',
  'extra-virgin', 'extra', 'virgin', 'light', 'dark', 'heavy', 'all-purpose', 'plain',
  'boneless', 'skinless', 'skin-on', 'peeled', 'seeded', 'pitted', 'trimmed',
  'halved', 'quartered', 'cubed', 'beaten', 'whisked', 'sifted', 'packed',
  'divided', 'optional', 'plus', 'more', 'for', 'serving', 'garnish', 'dusting',
  'taste', 'to', 'of', 'and', 'or', 'about', 'approx', 'approximately', 'into',
  'organic', 'low-sodium', 'reduced-sodium', 'unsweetened', 'sweetened',
  'ripe', 'sweet', 'yellow', 'red', 'white', 'brown', 'black', 'green',
  'baby', 'wild', 'flat-leaf', 'curly', 'italian', 'smoked', 'pure', 'zested',
  'juiced', 'rinsed', 'drained', 'thawed', 'toasted', 'roasted', 'stewed',
]);

// Generic words that should NEVER be matched alone as an ingredient in directions
const BANNED_SOLO_WORDS = new Set([
  'water', 'ice', 'heat', 'medium', 'high', 'low', 'small', 'large', 'pan', 'pot',
  'bowl', 'skillet', 'oven', 'sheet', 'baking', 'dish', 'plate', 'top', 'side',
  'bottom', 'half', 'quarter', 'third', 'rest', 'remaining', 'mixture', 'dough',
  'batter', 'sauce', 'filling', 'crust', 'glaze', 'paste', 'liquid', 'juices',
  'minutes', 'minute', 'hours', 'hour', 'seconds', 'degrees', 'temp', 'time',
  'piece', 'pieces', 'slice', 'slices', 'cube', 'cubes', 'chunk', 'chunks',
  'strip', 'strips', 'layer', 'layers', 'part', 'parts', 'taste', 'serving',
  'garnish', 'mix', 'blend', 'combine', 'stir', 'whisk', 'fold', 'add', 'pour',
  'sprinkle', 'season', 'coat', 'brush', 'drizzle', 'toss', 'cut', 'chop', 'dice',
  'mince', 'grate', 'zest', 'juice', 'peel', 'seed', 'core', 'trim', 'dry', 'wet',
  'dry-ingredients', 'ingredients', 'powder', 'extract', 'leaves', 'leaf', 'seeds',
  'flakes', 'chips', 'chunks', 'bits', 'drops', 'splash', 'drizzle', 'pinch',
  'dash', 'cup', 'cups', 'tbsp', 'tsp', 'oz', 'lb', 'lbs', 'gram', 'grams',
  'can', 'jar', 'package', 'stick', 'sticks', 'clove', 'cloves', 'sprig', 'sprigs',
  'breast', 'breasts', 'thigh', 'thighs', 'fillet', 'fillets', 'steak', 'steaks',
]);

// Pluralization pairs for smooth unit formatting when scaling
const UNIT_SINGULAR_TO_PLURAL: Record<string, string> = {
  cup: 'cups',
  teaspoon: 'teaspoons',
  tablespoon: 'tablespoons',
  ounce: 'ounces',
  pound: 'pounds',
  gram: 'grams',
  kilogram: 'kilograms',
  milliliter: 'milliliters',
  liter: 'liters',
  pint: 'pints',
  quart: 'quarts',
  gallon: 'gallons',
  pinch: 'pinches',
  dash: 'dashes',
  clove: 'cloves',
  sprig: 'sprigs',
  bunch: 'bunches',
  can: 'cans',
  jar: 'jars',
  package: 'packages',
  stick: 'sticks',
  slice: 'slices',
  head: 'heads',
  stalk: 'stalks',
  fillet: 'fillets',
  piece: 'pieces',
  handful: 'handfuls',
  sheet: 'sheets',
  inch: 'inches',
};

const UNIT_PLURAL_TO_SINGULAR: Record<string, string> = Object.fromEntries(
  Object.entries(UNIT_SINGULAR_TO_PLURAL).map(([s, p]) => [p, s])
);

function adjustUnitNumber(unit: string, scaledValue: number | undefined): string {
  if (scaledValue === undefined) return unit;
  const lower = unit.toLowerCase();
  if (scaledValue <= 1.01) {
    return UNIT_PLURAL_TO_SINGULAR[lower] || unit;
  }
  return UNIT_SINGULAR_TO_PLURAL[lower] || unit;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('ves') && word.length > 4) return `${word.slice(0, -3)}f`;
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && word.length > 4) {
    return word.slice(0, -1);
  }
  return word;
}

function phrasePattern(phrase: string): string {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  return words
    .map((w, idx) => {
      const base = escapeRegex(w);
      // Allow flexible singular/plural on the last word of a phrase
      if (idx === words.length - 1 && w.length >= 3) {
        if (w.endsWith('y') && w.length > 3) {
          return `(?:${escapeRegex(w.slice(0, -1))}(?:y|ies))`;
        }
        if (w.endsWith('o') && w.length > 3) {
          return `${base}(?:es|s)?`;
        }
        return `${base}(?:es|s)?`;
      }
      return base;
    })
    .join('[\\s-]+');
}

/**
 * Extracts a concise scaled amount + unit string (e.g. "2 cups", "3 cloves", "4 tbsp, divided")
 * along with the remaining ingredient description.
 */
function extractAmountAndName(
  line: ParsedIngredientLine,
  scale: number
): { amountLabel: string; nameText: string; fullIngredient: string } | null {
  if (line.isHeader || line.amountMin === undefined) return null;

  const formatted = formatScaledIngredient(line, scale);
  if (!formatted.quantity) return null;

  const fullIngredient = `${formatted.quantity} ${formatted.rest}`.trim();
  const isDivided = /\bdivided\b/i.test(line.restText);
  const scaledNumeric = (line.amountMax ?? line.amountMin) * scale;

  let rest = line.restText.trim();
  const unitParts: string[] = [];

  // Handle leading parenthetical package sizes like "(14 oz) can diced tomatoes"
  const parenMatch = rest.match(/^(\([^)]{1,24}\))\s+(.*)$/);
  if (parenMatch) {
    unitParts.push(parenMatch[1]);
    rest = parenMatch[2].trim();
  }

  // Extract up to 2 leading unit/size tokens (e.g. "large", "cups", "oz can")
  for (let i = 0; i < 2; i += 1) {
    const tokenMatch = rest.match(/^([a-zA-Z-]+\.?)\s+(.*)$/);
    if (!tokenMatch) break;
    const rawToken = tokenMatch[1];
    const cleanToken = rawToken.toLowerCase().replace(/\.$/, '');
    if (!MEASUREMENT_UNITS.has(cleanToken)) break;
    // Don't swallow size adjectives if there's only 1 word left after them? Actually e.g. "2 large eggs" -> unit "large" is great!
    unitParts.push(adjustUnitNumber(rawToken.replace(/\.$/, ''), scaledNumeric));
    rest = tokenMatch[2].trim();
  }

  const baseAmount = [formatted.quantity, ...unitParts].join(' ').trim();
  const amountLabel = isDivided ? `${baseAmount}, divided` : baseAmount;

  return {
    amountLabel,
    nameText: rest,
    fullIngredient,
  };
}

/**
 * Builds candidate search phrases and fallback head nouns for one ingredient line.
 */
function buildCandidatePhrases(nameText: string): { phrases: string[]; headNouns: string[] } {
  // Drop preparation notes after comma/semicolon and parenthetical remarks
  const primarySegment = nameText
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;]/)[0]
    .replace(/\b(?:or|plus)\b.*$/i, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!primarySegment) return { phrases: [], headNouns: [] };

  const allWords = primarySegment.split(/\s+/).filter(Boolean);
  // Remove leading "of" (e.g., "1 cup of chicken broth" -> "chicken broth")
  while (allWords.length > 0 && (allWords[0] === 'of' || MEASUREMENT_UNITS.has(allWords[0]))) {
    allWords.shift();
  }

  const meaningful = allWords.filter(
    (w) => w.length >= 2 && !STRIP_DESCRIPTORS.has(w) && !MEASUREMENT_UNITS.has(w)
  );

  // Also keep color/type modifiers when paired with a noun (e.g., "brown sugar", "olive oil", "black pepper", "red onion", "heavy cream")
  const keptWithModifiers = allWords.filter(
    (w) =>
      w.length >= 2 &&
      !MEASUREMENT_UNITS.has(w) &&
      (!STRIP_DESCRIPTORS.has(w) ||
        [
          'brown', 'white', 'red', 'green', 'yellow', 'black', 'dark', 'light',
          'heavy', 'sweet', 'smoked', 'all-purpose', 'extra-virgin', 'unsalted',
          'kosher', 'sea', 'dried', 'fresh', 'frozen', 'ground', 'whole',
        ].includes(w))
  );

  const phrases = new Set<string>();
  const headNouns = new Set<string>();

  if (keptWithModifiers.length >= 2) {
    const full = keptWithModifiers.slice(0, 3).join(' ');
    const lastTwo = keptWithModifiers.slice(-2).join(' ');
    phrases.add(full);
    phrases.add(lastTwo);
  }

  if (meaningful.length >= 2) {
    phrases.add(meaningful.slice(0, 3).join(' '));
    phrases.add(meaningful.slice(0, 2).join(' '));
    phrases.add(meaningful.slice(-2).join(' '));
  } else if (meaningful.length === 1) {
    const solo = singularizeWord(meaningful[0]);
    if (solo.length >= 3 && !BANNED_SOLO_WORDS.has(solo) && !BANNED_SOLO_WORDS.has(meaningful[0])) {
      phrases.add(solo);
    }
  }

  // Special case: "water" is allowed ONLY if the ingredient name is literally water (e.g. "1 cup warm water")
  if (meaningful.length === 1 && meaningful[0] === 'water') {
    phrases.add('water');
  }

  // Fallback head noun (last meaningful word, e.g. "chicken breast" -> "chicken" & "breast", "brown sugar" -> "sugar")
  if (meaningful.length >= 2) {
    const last = singularizeWord(meaningful[meaningful.length - 1]);
    if (last.length >= 3 && !BANNED_SOLO_WORDS.has(last) && !BANNED_SOLO_WORDS.has(meaningful[meaningful.length - 1])) {
      headNouns.add(last);
    }
    const first = singularizeWord(meaningful[0]);
    if (
      first.length >= 4 &&
      !BANNED_SOLO_WORDS.has(first) &&
      !STRIP_DESCRIPTORS.has(first) &&
      ['chicken', 'salmon', 'beef', 'pork', 'turkey', 'shrimp', 'tofu', 'garlic', 'lemon', 'lime', 'orange', 'pasta', 'spaghetti', 'butter', 'cheese', 'parmesan', 'cheddar', 'spinach', 'broccoli', 'potato', 'carrot', 'celery', 'onion', 'thyme', 'rosemary', 'basil', 'parsley', 'cilantro'].includes(first)
    ) {
      headNouns.add(first);
    }
  }

  return {
    phrases: Array.from(phrases).map((p) =>
      p
        .split(/\s+/)
        .map((w, i, arr) => (i === arr.length - 1 ? singularizeWord(w) : w))
        .join(' ')
    ),
    headNouns: Array.from(headNouns),
  };
}

/**
 * Checks whether the text immediately before a matched ingredient already states a quantity
 * (e.g., "melt 2 tbsp butter", "add half the flour", "reserve 1/2 cup pasta water").
 */
function alreadyHasLeadingAmount(textBefore: string): boolean {
  const tail = textBefore.slice(-36);
  // Explicit number/fraction/quantity word followed by optional unit/adjectives/of/the right before the ingredient
  return /(?:^|[\s,(])(?:\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+|[¼½¾⅓⅔⅛⅜⅝⅞]|half|third|quarter|remaining|rest\s+of|another|extra|more)\s+(?:(?:[a-zA-Z-]+\.?\s+){0,3})?(?:of\s+)?(?:the\s+)?$/i.test(
    tail
  );
}

/**
 * Prepares a lookup matcher for a recipe's ingredients at the current serving scale.
 */
export function buildStepIngredientMatcher(ingredientsText: string, scale: number) {
  const parsed = parseIngredientsText(ingredientsText);
  const indexed: IndexedIngredient[] = [];
  const headNounCounts = new Map<string, number>();
  const phraseCounts = new Map<string, number>();

  for (const line of parsed) {
    const extracted = extractAmountAndName(line, scale);
    if (!extracted) continue;

    const { phrases, headNouns } = buildCandidatePhrases(extracted.nameText);
    if (phrases.length === 0 && headNouns.length === 0) continue;

    for (const p of phrases) {
      phraseCounts.set(p, (phraseCounts.get(p) || 0) + 1);
    }
    for (const h of headNouns) {
      headNounCounts.set(h, (headNounCounts.get(h) || 0) + 1);
    }

    indexed.push({
      lineIndex: line.index,
      amountLabel: extracted.amountLabel,
      fullIngredient: extracted.fullIngredient,
      phrases,
      headNouns,
    });
  }

  // Build ordered matcher list: longest specific phrases first, then unique head nouns
  const matchers: Array<{
    regex: RegExp;
    ingredient: IndexedIngredient;
    priorityLen: number;
  }> = [];

  for (const ing of indexed) {
    const allowedPhrases = new Set<string>();
    for (const p of ing.phrases) {
      // Only allow a phrase if it uniquely identifies this ingredient (not ambiguous across 2 lines)
      if ((phraseCounts.get(p) || 0) === 1) {
        allowedPhrases.add(p);
      }
    }
    for (const h of ing.headNouns) {
      // Only allow fallback head noun if unique across all ingredients AND not already a conflicting phrase
      if ((headNounCounts.get(h) || 0) === 1 && (phraseCounts.get(h) || 0) <= 1) {
        allowedPhrases.add(h);
      }
    }

    for (const phrase of allowedPhrases) {
      const pat = phrasePattern(phrase);
      if (!pat) continue;
      matchers.push({
        regex: new RegExp(`\\b(${pat})\\b`, 'gi'),
        ingredient: ing,
        priorityLen: phrase.length,
      });
    }
  }

  // Longest phrases match first (e.g. "brown sugar" before "sugar", "olive oil" before "oil")
  matchers.sort((a, b) => b.priorityLen - a.priorityLen);

  /**
   * Parses a single recipe step into text, clickable timer, and inline ingredient-amount segments.
   */
  return function parseStepWithIngredients(
    stepText: string,
    includeInlineAmounts: boolean
  ): StepSegment[] {
    const timerSegments = parseStepTimers(stepText);
    if (!includeInlineAmounts || matchers.length === 0) {
      return timerSegments.map((seg) => ({ ...seg }));
    }

    // Track which ingredient lines have already been annotated in THIS step (max 1 badge per ingredient per step)
    const annotatedIngredients = new Set<number>();
    const finalSegments: StepSegment[] = [];

    for (const seg of timerSegments) {
      if (seg.type === 'timer') {
        finalSegments.push({ ...seg });
        continue;
      }

      const chunk = seg.text;
      // Find non-overlapping matches across this text chunk
      const hits: Array<{
        start: number;
        end: number;
        matchedText: string;
        ingredient: IndexedIngredient;
      }> = [];

      const overlapsExisting = (start: number, end: number) =>
        hits.some((h) => start < h.end && end > h.start);

      for (const m of matchers) {
        if (annotatedIngredients.has(m.ingredient.lineIndex)) continue;
        m.regex.lastIndex = 0;

        let match: RegExpExecArray | null;
        while ((match = m.regex.exec(chunk)) !== null) {
          const start = match.index;
          const end = start + match[0].length;
          if (overlapsExisting(start, end)) continue;

          const textBefore = chunk.slice(0, start);
          if (alreadyHasLeadingAmount(textBefore)) continue;

          hits.push({
            start,
            end,
            matchedText: match[0],
            ingredient: m.ingredient,
          });
          annotatedIngredients.add(m.ingredient.lineIndex);
          break; // Annotate first valid mention of this ingredient in this step
        }
      }

      if (hits.length === 0) {
        finalSegments.push({ type: 'text', text: chunk });
        continue;
      }

      hits.sort((a, b) => a.start - b.start);

      let cursor = 0;
      for (const hit of hits) {
        if (hit.start > cursor) {
          finalSegments.push({ type: 'text', text: chunk.slice(cursor, hit.start) });
        }
        finalSegments.push({
          type: 'ingredient',
          text: hit.matchedText,
          amountLabel: hit.ingredient.amountLabel,
          fullIngredient: hit.ingredient.fullIngredient,
          ingredientIndex: hit.ingredient.lineIndex,
        });
        cursor = hit.end;
      }

      if (cursor < chunk.length) {
        finalSegments.push({ type: 'text', text: chunk.slice(cursor) });
      }
    }

    return finalSegments;
  };
}
