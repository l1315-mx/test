import type { ParsedIngredientLine } from './types';

const UNICODE_FRACTIONS: Record<string, string> = {
  '¼': ' 1/4',
  '½': ' 1/2',
  '¾': ' 3/4',
  '⅐': ' 1/7',
  '⅑': ' 1/9',
  '⅒': ' 1/10',
  '⅓': ' 1/3',
  '⅔': ' 2/3',
  '⅕': ' 1/5',
  '⅖': ' 2/5',
  '⅗': ' 3/5',
  '⅘': ' 4/5',
  '⅙': ' 1/6',
  '⅚': ' 5/6',
  '⅛': ' 1/8',
  '⅜': ' 3/8',
  '⅝': ' 5/8',
  '⅞': ' 7/8',
};

const KNOWN_UNITS = new Set([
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
  'inch', 'inches', 'in', 'small', 'medium', 'large', 'extra-large',
]);

const DESCRIPTOR_WORDS = new Set([
  'fresh', 'freshly', 'dried', 'frozen', 'canned', 'cooked', 'raw', 'uncooked',
  'chopped', 'finely', 'coarsely', 'roughly', 'diced', 'minced', 'sliced',
  'thinly', 'thickly', 'grated', 'shredded', 'crushed', 'ground', 'whole',
  'melted', 'softened', 'chilled', 'cold', 'warm', 'hot', 'room', 'temperature',
  'unsalted', 'salted', 'kosher', 'sea', 'flaky', 'fine', 'coarse',
  'extra-virgin', 'virgin', 'light', 'dark', 'heavy', 'all-purpose', 'plain',
  'boneless', 'skinless', 'skin-on', 'peeled', 'seeded', 'pitted', 'trimmed',
  'halved', 'quartered', 'cubed', 'beaten', 'whisked', 'sifted', 'packed',
  'divided', 'optional', 'plus', 'more', 'for', 'serving', 'garnish', 'dusting',
  'taste', 'to', 'of', 'and', 'or', 'about', 'approx', 'approximately', 'into',
  'organic', 'low-sodium', 'reduced-sodium', 'unsweetened', 'sweetened',
  'ripe', 'sweet', 'yellow', 'red', 'white', 'brown', 'black', 'green',
  'baby', 'wild', 'flat-leaf', 'curly', 'italian', 'smoked', 'pure',
]);

function normalizeUnicodeFractions(str: string): string {
  let out = str;
  for (const [sym, repl] of Object.entries(UNICODE_FRACTIONS)) {
    out = out.replaceAll(sym, repl);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function parseSingleNumber(token: string): number | undefined {
  const cleaned = token.trim();
  if (!cleaned) return undefined;

  const mixed = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    return den !== 0 ? whole + num / den : undefined;
  }

  const frac = cleaned.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    return den !== 0 ? num / den : undefined;
  }

  const dec = Number(cleaned);
  return Number.isFinite(dec) ? dec : undefined;
}

const NUM_PATTERN = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?)';
const LEADING_AMOUNT_REGEX = new RegExp(
  `^(${NUM_PATTERN})(?:\\s*(?:-|–|—|to)\\s*(${NUM_PATTERN}))?(?:\\s+|(?=[a-zA-Z]))(.*)$`,
  'i'
);

export function formatScaledQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';

  const whole = Math.floor(value);
  const rem = value - whole;

  const fractions: Array<[number, string]> = [
    [0, ''],
    [1 / 8, '1/8'],
    [1 / 4, '1/4'],
    [1 / 3, '1/3'],
    [3 / 8, '3/8'],
    [1 / 2, '1/2'],
    [5 / 8, '5/8'],
    [2 / 3, '2/3'],
    [3 / 4, '3/4'],
    [7 / 8, '7/8'],
    [1, '1'],
  ];

  let bestFrac = '';
  let bestDiff = Infinity;
  for (const [fVal, label] of fractions) {
    const diff = Math.abs(rem - fVal);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestFrac = label;
    }
  }

  if (bestDiff <= 0.045) {
    if (bestFrac === '1') return String(whole + 1);
    if (bestFrac === '') return String(whole || Number(value.toFixed(2)));
    return whole > 0 ? `${whole} ${bestFrac}` : bestFrac;
  }

  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function extractCoreIngredient(restText: string): string | undefined {
  let cleaned = restText
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(',')[0]
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  // Strip leading units
  while (words.length > 0 && KNOWN_UNITS.has(words[0])) {
    words.shift();
  }

  const meaningful = words.filter(
    (w) => w.length > 1 && !KNOWN_UNITS.has(w) && !DESCRIPTOR_WORDS.has(w)
  );

  if (meaningful.length === 0) return undefined;

  // Keep up to 2–3 core words (e.g., "chicken breast", "olive oil", "chocolate chips")
  const core = meaningful.slice(0, 2).join(' ');
  return core.replace(/s$/, (m, offset, full) =>
    full.length > 4 && !full.endsWith('ss') && !full.endsWith('us') ? '' : m
  );
}

export function parseIngredientsText(ingredientsText: string): ParsedIngredientLine[] {
  const lines = ingredientsText.split(/\r?\n/);
  const result: ParsedIngredientLine[] = [];

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('##')) {
      result.push({
        index,
        raw: trimmed,
        isHeader: true,
        headerText: trimmed.replace(/^#+\s*/, '').trim(),
        restText: '',
      });
      return;
    }

    if (trimmed.endsWith(':') && trimmed.length <= 60 && !/\d/.test(trimmed)) {
      result.push({
        index,
        raw: trimmed,
        isHeader: true,
        headerText: trimmed.slice(0, -1).trim(),
        restText: '',
      });
      return;
    }

    const normalized = normalizeUnicodeFractions(trimmed.replace(/^[-*•]\s*/, ''));
    const match = normalized.match(LEADING_AMOUNT_REGEX);

    if (match) {
      const minVal = parseSingleNumber(match[1]);
      const maxVal = match[2] ? parseSingleNumber(match[2]) : undefined;
      const restText = match[3].trim();
      result.push({
        index,
        raw: trimmed,
        isHeader: false,
        amountMin: minVal,
        amountMax: maxVal,
        amountRaw: match[2] ? `${match[1]}–${match[2]}` : match[1],
        restText,
        coreIngredient: extractCoreIngredient(restText),
      });
    } else {
      result.push({
        index,
        raw: trimmed,
        isHeader: false,
        restText: normalized,
        coreIngredient: extractCoreIngredient(normalized),
      });
    }
  });

  return result;
}

export function formatScaledIngredient(line: ParsedIngredientLine, scale: number): {
  quantity: string;
  rest: string;
} {
  if (line.amountMin === undefined) {
    return { quantity: '', rest: line.restText };
  }
  const scaledMin = formatScaledQuantity(line.amountMin * scale);
  if (line.amountMax !== undefined) {
    const scaledMax = formatScaledQuantity(line.amountMax * scale);
    return { quantity: `${scaledMin}–${scaledMax}`, rest: line.restText };
  }
  return { quantity: scaledMin, rest: line.restText };
}

export function extractIngredientKeys(ingredientsText: string): string[] {
  const parsed = parseIngredientsText(ingredientsText);
  const keys = new Set<string>();
  for (const line of parsed) {
    if (!line.isHeader && line.coreIngredient) {
      keys.add(line.coreIngredient);
    }
  }
  return Array.from(keys).slice(0, 80);
}
