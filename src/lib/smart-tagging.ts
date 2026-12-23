import type { Recipe } from './types';

export type RecipeCategoryId =
  | 'dinner'
  | 'baking'
  | 'breakfast'
  | 'soups'
  | 'salads-sides'
  | 'lunch'
  | 'appetizers'
  | 'sauces'
  | 'drinks'
  | 'other';

export interface RecipeCategoryMeta {
  id: RecipeCategoryId;
  label: string;
  shortLabel: string;
  primaryTag: string;
  description: string;
  badgeClass: string;
}

export const RECIPE_CATEGORIES: RecipeCategoryMeta[] = [
  {
    id: 'dinner',
    label: 'Dinner & Mains',
    shortLabel: 'Dinner',
    primaryTag: 'dinner',
    description: 'Entrees, roasts, pastas, casseroles, and weeknight mains',
    badgeClass: 'bg-m3-primary-container text-m3-on-primary-container',
  },
  {
    id: 'baking',
    label: 'Baking & Sweets',
    shortLabel: 'Baking',
    primaryTag: 'baking',
    description: 'Cookies, cakes, pies, breads, pastries, and desserts',
    badgeClass: 'bg-rose-50 text-rose-800',
  },
  {
    id: 'breakfast',
    label: 'Breakfast & Brunch',
    shortLabel: 'Breakfast',
    primaryTag: 'breakfast',
    description: 'Pancakes, eggs, oats, waffles, and morning favorites',
    badgeClass: 'bg-amber-50 text-amber-900',
  },
  {
    id: 'soups',
    label: 'Soups, Stews & Chili',
    shortLabel: 'Soups & Stews',
    primaryTag: 'soup',
    description: 'Broths, chowders, chilies, stews, and noodle soups',
    badgeClass: 'bg-sky-50 text-sky-900',
  },
  {
    id: 'salads-sides',
    label: 'Sides & Salads',
    shortLabel: 'Sides & Salads',
    primaryTag: 'side-dish',
    description: 'Salads, roasted vegetables, grains, and accompaniments',
    badgeClass: 'bg-herb-soft text-herb',
  },
  {
    id: 'lunch',
    label: 'Lunch & Sandwiches',
    shortLabel: 'Lunch',
    primaryTag: 'lunch',
    description: 'Sandwiches, wraps, melts, bowls, and midday meals',
    badgeClass: 'bg-m3-secondary-container text-m3-on-secondary-container',
  },
  {
    id: 'appetizers',
    label: 'Appetizers & Snacks',
    shortLabel: 'Appetizers',
    primaryTag: 'appetizer',
    description: 'Dips, finger foods, party bites, and snacks',
    badgeClass: 'bg-m3-tertiary-container text-m3-on-tertiary-container',
  },
  {
    id: 'sauces',
    label: 'Sauces & Condiments',
    shortLabel: 'Sauces',
    primaryTag: 'sauce',
    description: 'Dressings, marinades, gravies, salsas, and spice rubs',
    badgeClass: 'bg-teal-50 text-teal-900',
  },
  {
    id: 'drinks',
    label: 'Drinks & Smoothies',
    shortLabel: 'Drinks',
    primaryTag: 'drink',
    description: 'Smoothies, coffee drinks, punches, and cocktails',
    badgeClass: 'bg-cyan-50 text-cyan-900',
  },
  {
    id: 'other',
    label: 'Other Recipes',
    shortLabel: 'Other',
    primaryTag: '',
    description: 'Uncategorized family cards',
    badgeClass: 'bg-m3-surface-container-high text-ink-muted',
  },
];

const CATEGORY_MAP = new Map<RecipeCategoryId, RecipeCategoryMeta>(
  RECIPE_CATEGORIES.map((c) => [c.id, c])
);

export function getCategoryMeta(id: RecipeCategoryId): RecipeCategoryMeta {
  return CATEGORY_MAP.get(id) || CATEGORY_MAP.get('other')!;
}

export interface RecipeAnalysisInput {
  title: string;
  summary?: string;
  ingredientsText?: string;
  steps?: string[];
  tags?: string[];
  prepMinutes?: number;
  cookMinutes?: number;
  collectionNames?: string[];
}

export interface RecipeSmartAnalysis {
  primaryCategory: RecipeCategoryMeta;
  secondaryCategories: RecipeCategoryMeta[];
  suggestedTags: string[];
  confidence: 'high' | 'medium' | 'low';
}

interface KeywordRule {
  pattern: RegExp;
  weight: number;
}

const EXPLICIT_TAG_OVERRIDES: Record<string, RecipeCategoryId> = {
  dinner: 'dinner',
  main: 'dinner',
  'main-dish': 'dinner',
  'main-course': 'dinner',
  entree: 'dinner',
  supper: 'dinner',
  baking: 'baking',
  baked: 'baking',
  dessert: 'baking',
  desserts: 'baking',
  sweets: 'baking',
  pastry: 'baking',
  cookies: 'baking',
  cake: 'baking',
  bread: 'baking',
  pie: 'baking',
  breakfast: 'breakfast',
  brunch: 'breakfast',
  morning: 'breakfast',
  soup: 'soups',
  soups: 'soups',
  stew: 'soups',
  chili: 'soups',
  chowder: 'soups',
  side: 'salads-sides',
  sides: 'salads-sides',
  'side-dish': 'salads-sides',
  salad: 'salads-sides',
  salads: 'salads-sides',
  lunch: 'lunch',
  sandwich: 'lunch',
  sandwiches: 'lunch',
  wrap: 'lunch',
  appetizer: 'appetizers',
  appetizers: 'appetizers',
  snack: 'appetizers',
  snacks: 'appetizers',
  dip: 'appetizers',
  starter: 'appetizers',
  sauce: 'sauces',
  sauces: 'sauces',
  dressing: 'sauces',
  marinade: 'sauces',
  condiment: 'sauces',
  rub: 'sauces',
  drink: 'drinks',
  drinks: 'drinks',
  beverage: 'drinks',
  smoothie: 'drinks',
  cocktail: 'drinks',
};

const CATEGORY_TITLE_RULES: Record<Exclude<RecipeCategoryId, 'other'>, KeywordRule[]> = {
  baking: [
    {
      pattern:
        /\b(?:cookies?|brownies?|blondies?|cupcakes?|cheesecake|cakes?|pound\s*cake|coffee\s*cake|bundt|torte|tart|galette|cobbler|crumble|crisp|macarons?|meringues?|fudge|truffles?|bark|shortbread|biscotti|snickerdoodles?|scones?|danish|croissants?|brioche|cinnamon\s*rolls?|sticky\s*buns?|sourdough|focaccia|baguette|ciabatta|challah|banana\s*bread|zucchini\s*bread|pumpkin\s*bread|quick\s*bread|loaf|donuts?|doughnuts?|churros?|beignets?|eclairs?|profiteroles?|pavlova|tiramisu|panna\s*cotta|creme\s*brulee|pudding|mousse|sorbet|ice\s*cream|gelato|frosting|buttercream|icing|muffins?|pies?)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:sweet|chocolate\s*chip|caramel|vanilla\s*bean|dessert|baking|pastry|crust)\b/i, weight: 4 },
  ],
  dinner: [
    {
      pattern:
        /\b(?:pot\s*pie|shepherd'?s?\s*pie|cottage\s*pie|chicken|salmon|cod|halibut|tilapia|shrimp|scallops?|steak|beef|brisket|roast|pork|tenderloin|chops?|ribs?|lamb|meatballs?|meatloaf|lasagna|spaghetti|bolognese|alfredo|carbonara|risotto|gnocchi|ravioli|tortellini|fettuccine|penne|rigatoni|ziti|pasta|stir[\s-]*fry|teriyaki|curry|tikka\s*masala|pad\s*thai|enchiladas?|fajitas?|tacos?|burritos?|carnitas|birria|casserole|bake|gratin|stuffed\s*peppers?|jambalaya|paella|pizza|calzone|stromboli|pot\s*roast|stroganoff|piccata|marsala|parmesan|parmigiana|schnitzel|katsu|bibimbap|bulgogi|kabobs?|kebabs?|skewers?|gyros?|shawarma)\b/i,
      weight: 7,
    },
    { pattern: /\b(?:dinner|entree|main|supper|weeknight|skillet|sheet\s*pan|baked\s*chicken|roasted)\b/i, weight: 4 },
  ],
  breakfast: [
    {
      pattern:
        /\b(?:pancakes?|waffles?|french\s*toast|crepes?|omelet(?:te)?|frittata|quiche|shakshuka|scrambled\s*eggs?|poached\s*eggs?|eggs?\s*benedict|breakfast\s*(?:burrito|taco|sandwich|bowl|casserole|skillet|hash)|hash\s*browns?|home\s*fries|oatmeal|overnight\s*oats|porridge|granola|parfait|acai|smoothie\s*bowl|avocado\s*toast|bagels?|popovers?|dutch\s*baby|huevos\s*rancheros|chilaquiles|biscuits?\s*and\s*gravy)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:breakfast|brunch|morning)\b/i, weight: 6 },
  ],
  soups: [
    {
      pattern:
        /\b(?:soups?|stews?|chili|chowder|bisque|gumbo|ramen|pho|udon\s*soup|minestrone|gazpacho|borscht|pozole|menudo|tom\s*kha|tom\s*yum|miso\s*soup|french\s*onion|chicken\s*noodle|broccoli\s*cheddar|potato\s*leek|split\s*pea|lentil\s*soup|tortilla\s*soup|avgolemono|consomme|broth)\b/i,
      weight: 9,
    },
  ],
  'salads-sides': [
    {
      pattern:
        /\b(?:salads?|coleslaw|slaw|tabbouleh|fattoush|caprese|nicoise|waldorf|caesar|cobb|mashed\s*potatoes?|scalloped\s*potatoes?|potato\s*salad|pasta\s*salad|macaroni\s*salad|roasted\s*(?:vegetables?|veggies?|broccoli|cauliflower|carrots?|brussels|asparagus|potatoes?|squash|beets?)|green\s*beans?|creamed\s*(?:spinach|corn)|elote|cornbread|garlic\s*bread|dinner\s*rolls?|stuffing|dressing\s*side|rice\s*pilaf|fried\s*rice|cilantro\s*lime\s*rice|polenta|couscous|quinoa\s*salad|roasted\s*sweet\s*potatoes?|french\s*fries|potato\s*wedges|tater\s*tots|onion\s*rings|baked\s*beans?|ratatouille)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:side\s*dish|side|veggie|greens)\b/i, weight: 5 },
  ],
  lunch: [
    {
      pattern:
        /\b(?:sandwich(?:es)?|panini|grilled\s*cheese|melt|reuben|blt|club\s*sandwich|po'?boy|banh\s*mi|philly\s*cheesesteak|cubano|wrap|wraps|quesadilla|burger|burgers|hot\s*dog|tuna\s*salad|chicken\s*salad|egg\s*salad|grain\s*bowl|buddha\s*bowl|poke\s*bowl|burrito\s*bowl|flatbread|pita\s*pocket|gyro\s*wrap|sub|hoagie)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:lunch|midday|lunchbox|meal\s*prep)\b/i, weight: 5 },
  ],
  appetizers: [
    {
      pattern:
        /\b(?:appetizers?|dips?|hummus|guacamole|baba\s*ganoush|tzatziki|queso|spinach\s*artichoke|buffalo\s*chicken\s*dip|bruschetta|crostini|deviled\s*eggs?|stuffed\s*mushrooms?|jalapeno\s*poppers?|mozzarella\s*sticks?|spring\s*rolls?|egg\s*rolls?|dumplings?|potstickers?|gyoza|empanadas?|samosas?|nachos?|sliders?|wings?|charcuterie|cheese\s*ball|pigs?\s*in\s*a\s*blanket|bite[s]?|popcorn|trail\s*mix|chex\s*mix|energy\s*bites?|roasted\s*chickpeas?|edamame|ceviche|taquitos?)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:snack|snacks|party|finger\s*food|starter|hors\s*d'?oeuvre)\b/i, weight: 6 },
  ],
  sauces: [
    {
      pattern:
        /\b(?:sauces?|vinaigrette|salad\s*dressing|dressing|marinades?|glazes?|gravies?|gravy|pesto|chimichurri|aioli|mayonnaise|hollandaise|bearnaise|bechamel|teriyaki\s*sauce|bbq\s*sauce|barbecue\s*sauce|hot\s*sauce|salsa|pico\s*de\s*gallo|chutney|compote|curd|jam|jelly|marmalade|relish|pickles?|pickled|spice\s*rub|dry\s*rub|seasoning\s*(?:mix|blend)|taco\s*seasoning|ranch\s*dressing|tahini\s*sauce|peanut\s*sauce|tartar\s*sauce|remoulade|enchilada\s*sauce|marinara)\b/i,
      weight: 9,
    },
  ],
  drinks: [
    {
      pattern:
        /\b(?:smoothies?|milkshakes?|shakes?|lattes?|cappuccino|espresso|cold\s*brew|iced\s*coffee|iced\s*tea|matcha|chai|hot\s*chocolate|cocoa|lemonade|limeade|agua\s*fresca|horchata|punch|cider|eggnog|sangria|margarita|mojito|martini|spritz|bellini|mimosa|bloody\s*mary|negroni|old\s*fashioned|paloma|cocktail|mocktail|refresher|tonic|kombucha|lassi)\b/i,
      weight: 9,
    },
    { pattern: /\b(?:drink|drinks|beverage|sip)\b/i, weight: 6 },
  ],
};

const INGREDIENT_SIGNALS: Record<Exclude<RecipeCategoryId, 'other'>, KeywordRule[]> = {
  baking: [
    { pattern: /\b(?:baking\s*powder|baking\s*soda|vanilla\s*extract|powdered\s*sugar|confectioners'?\s*sugar|brown\s*sugar|granulated\s*sugar|chocolate\s*chips?|cocoa\s*powder|active\s*dry\s*yeast|instant\s*yeast|sourdough\s*starter|pie\s*crust|cake\s*flour|bread\s*flour|all-purpose\s*flour|cream\s*of\s*tartar|almond\s*extract|sprinkles)\b/i, weight: 2 },
  ],
  dinner: [
    { pattern: /\b(?:chicken\s*(?:breast|thigh|drumstick)|ground\s*(?:beef|turkey|pork)|salmon\s*fillet|pork\s*(?:chop|loin|tenderloin)|steak|ribeye|sirloin|shrimp|sausage|spaghetti|fettuccine|penne|rigatoni|lasagna\s*noodles?|arborio\s*rice|tortillas?|enchilada\s*sauce|marinara)\b/i, weight: 2 },
  ],
  breakfast: [
    { pattern: /\b(?:maple\s*syrup|rolled\s*oats|steel[\s-]*cut\s*oats|pancake\s*mix|breakfast\s*sausage|bacon|english\s*muffin|hash\s*browns?|granola)\b/i, weight: 2 },
  ],
  soups: [
    { pattern: /\b(?:chicken\s*(?:broth|stock)|beef\s*(?:broth|stock)|vegetable\s*(?:broth|stock)|bone\s*broth|dashi|bouillon|bay\s*leaf|bay\s*leaves)\b/i, weight: 2 },
  ],
  'salads-sides': [
    { pattern: /\b(?:mixed\s*greens|arugula|romaine|baby\s*spinach|spring\s*mix|kale|croutons?|vinaigrette|feta|cucumber|cherry\s*tomatoes?|radishes?)\b/i, weight: 1.5 },
  ],
  lunch: [
    { pattern: /\b(?:bread\s*slices?|sourdough\s*slices?|ciabatta\s*roll|hoagie|pita|tortilla\s*wrap|deli\s*(?:turkey|ham)|mayonnaise|dijon\s*mustard|deli\s*meat)\b/i, weight: 1.5 },
  ],
  appetizers: [
    { pattern: /\b(?:tortilla\s*chips?|crackers?|baguette\s*slices?|wonton\s*wrappers?|cream\s*cheese|phyllo|puff\s*pastry|chicken\s*wings?)\b/i, weight: 1.5 },
  ],
  sauces: [
    { pattern: /\b(?:apple\s*cider\s*vinegar|balsamic\s*vinegar|rice\s*vinegar|white\s*wine\s*vinegar|fish\s*sauce|worcestershire|soy\s*sauce|tamari|tahini|mayonnaise|dijon)\b/i, weight: 0.7 },
  ],
  drinks: [
    { pattern: /\b(?:ice\s*cubes?|crushed\s*ice|club\s*soda|sparkling\s*water|espresso|cold\s*brew|protein\s*powder|frozen\s*(?:berries|banana|mango)|vodka|gin|rum|tequila|bourbon|whiskey|prosecco)\b/i, weight: 2.5 },
  ],
};

interface AutoTagRule {
  tag: string;
  pattern: RegExp;
  searchIn?: 'all' | 'titleAndSummary' | 'ingredientsAndTitle' | 'stepsAndTitle';
}

const AUTO_TAG_RULES: AutoTagRule[] = [
  // Methods & Equipment
  { tag: 'air-fryer', pattern: /\bair[\s-]*fry(?:er|ing|ed)?\b/i, searchIn: 'all' },
  { tag: 'slow-cooker', pattern: /\b(?:slow[\s-]*cooker|crock[\s-]*pot)\b/i, searchIn: 'all' },
  { tag: 'instant-pot', pattern: /\b(?:instant[\s-]*pot|pressure[\s-]*cooker)\b/i, searchIn: 'all' },
  { tag: 'one-pot', pattern: /\b(?:one[\s-]*pot|one[\s-]*pan|one[\s-]*skillet|one[\s-]*bowl)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'sheet-pan', pattern: /\bsheet[\s-]*pan\b/i, searchIn: 'all' },
  { tag: 'grilled', pattern: /\b(?:grill(?:ed|ing)?|barbecue|bbq|charcoal)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'no-bake', pattern: /\bno[\s-]*bake\b/i, searchIn: 'titleAndSummary' },
  // Cuisines
  { tag: 'italian', pattern: /\b(?:italian|lasagna|spaghetti|risotto|gnocchi|pesto|marinara|parmigiana|parmesan|alfredo|carbonara|focaccia|tiramisu|caprese|bolognese|piccata|marsala)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'mexican', pattern: /\b(?:mexican|tacos?|enchiladas?|fajitas?|burritos?|quesadillas?|guacamole|carnitas|birria|elote|pozole|chilaquiles|salsa\s*verde|pico\s*de\s*gallo|chipotle)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'asian', pattern: /\b(?:stir[\s-]*fry|teriyaki|ramen|pho|pad\s*thai|lo\s*mein|chow\s*mein|fried\s*rice|bibimbap|bulgogi|dumplings?|gyoza|katsu|general\s*tso|kung\s*pao|sesame\s*chicken|orange\s*chicken|miso)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'indian', pattern: /\b(?:curry|tikka\s*masala|butter\s*chicken|biryani|naan|samosa|tandoori|dal|chana\s*masala|garam\s*masala|korma)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'mediterranean', pattern: /\b(?:mediterranean|greek|tzatziki|hummus|falafel|gyro|shawarma|tabbouleh|shakshuka|souvlaki|baklava|fattoush)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'southern', pattern: /\b(?:southern|gumbo|jambalaya|cornbread|biscuits?\s*and\s*gravy|shrimp\s*and\s*grits|buttermilk\s*biscuits?|fried\s*chicken|peach\s*cobbler)\b/i, searchIn: 'titleAndSummary' },
  // Key ingredients / dishes
  { tag: 'chicken', pattern: /\bchicken\b/i, searchIn: 'titleAndSummary' },
  { tag: 'beef', pattern: /\b(?:beef|steak|brisket|sirloin|ribeye|pot\s*roast|meatloaf|bolognese)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'pork', pattern: /\b(?:pork|bacon|ham|carnitas|prosciutto|chorizo|pancetta)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'seafood', pattern: /\b(?:salmon|shrimp|cod|halibut|tilapia|tuna|crab|lobster|scallops?|clams?|mussels?|fish|trout|mahi)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'pasta', pattern: /\b(?:pasta|spaghetti|fettuccine|penne|rigatoni|ziti|lasagna|ravioli|tortellini|mac\s*(?:and|&)\s*cheese|macaroni|orzo|linguine|gnocchi|noodles?)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'chocolate', pattern: /\b(?:chocolate|cocoa|brownie|fudge|ganache)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'bread', pattern: /\b(?:sourdough|bread|focaccia|baguette|brioche|rolls?|biscuits?|loaf)\b/i, searchIn: 'titleAndSummary' },
  // Occasion & style
  { tag: 'holiday', pattern: /\b(?:thanksgiving|christmas|easter|holiday|pumpkin\s*pie|gingerbread|eggnog|stuffing|cranberry|sugar\s*cookies?)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'comfort-food', pattern: /\b(?:pot\s*pie|mac\s*(?:and|&)\s*cheese|meatloaf|casserole|lasagna|chili|stew|mashed\s*potatoes?|grilled\s*cheese|chicken\s*noodle|biscuits?\s*and\s*gravy)\b/i, searchIn: 'titleAndSummary' },
  { tag: 'gluten-free', pattern: /\bgluten[\s-]*free\b/i, searchIn: 'titleAndSummary' },
  { tag: 'dairy-free', pattern: /\bdairy[\s-]*free\b/i, searchIn: 'titleAndSummary' },
  { tag: 'vegan', pattern: /\bvegan\b/i, searchIn: 'titleAndSummary' },
  { tag: 'vegetarian', pattern: /\bvegetarian\b/i, searchIn: 'titleAndSummary' },
];

const MEAT_OR_FISH_REGEX =
  /\b(?:chicken|beef|pork|steak|bacon|ham|sausage|turkey|lamb|veal|duck|venison|prosciutto|pepperoni|salami|chorizo|pancetta|anchov|salmon|shrimp|prawn|cod|tuna|fish|crab|lobster|scallop|clam|mussel|oyster|tilapia|halibut|trout|meatball|meatloaf|brisket|ribs?|chicken\s*broth|beef\s*broth|chicken\s*stock|beef\s*stock|fish\s*sauce|gelatin)\b/i;

const GLOBAL_REGEX_CACHE = new WeakMap<RegExp, RegExp>();

const EXPLICIT_TAG_OVERRIDE_PATTERNS: Array<{
  regex: RegExp;
  cat: Exclude<RecipeCategoryId, 'other'>;
}> = (
  Object.entries(EXPLICIT_TAG_OVERRIDES) as Array<[string, RecipeCategoryId]>
)
  .filter(
    (entry): entry is [string, Exclude<RecipeCategoryId, 'other'>] => entry[1] !== 'other'
  )
  .map(([key, cat]) => ({
    regex: new RegExp(`\\b${key.replace('-', '[\\s-]?')}\\b`, 'i'),
    cat,
  }));

function countRegexMatches(text: string, regex: RegExp): number {
  let globalRegex = GLOBAL_REGEX_CACHE.get(regex);
  if (!globalRegex) {
    globalRegex = new RegExp(
      regex.source,
      regex.flags.includes('g') ? regex.flags : `${regex.flags}g`
    );
    GLOBAL_REGEX_CACHE.set(regex, globalRegex);
  }
  globalRegex.lastIndex = 0;
  let count = 0;
  for (const _ of text.matchAll(globalRegex)) {
    count++;
    if (count >= 5) break;
  }
  return count;
}

export function analyzeRecipeForTagsAndGroup(input: RecipeAnalysisInput): RecipeSmartAnalysis {
  const title = (input.title || '').trim();
  const summary = (input.summary || '').trim();
  const ingredientsText = (input.ingredientsText || '').trim();
  const stepsText = (input.steps || []).join('\n');
  const existingTags = (input.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const collectionNames = (input.collectionNames || []).map((c) => c.trim().toLowerCase()).filter(Boolean);

  const titleAndSummary = `${title} ${summary}`;
  const fullText = `${title}\n${summary}\n${ingredientsText}\n${stepsText}`;

  const scores = new Map<Exclude<RecipeCategoryId, 'other'>, number>([
    ['dinner', 0],
    ['baking', 0],
    ['breakfast', 0],
    ['soups', 0],
    ['salads-sides', 0],
    ['lunch', 0],
    ['appetizers', 0],
    ['sauces', 0],
    ['drinks', 0],
  ]);

  const addScore = (cat: Exclude<RecipeCategoryId, 'other'>, pts: number) => {
    scores.set(cat, (scores.get(cat) || 0) + pts);
  };

  // 1. Strong signal from explicit user tags & collection names
  for (const tag of existingTags) {
    const mapped = EXPLICIT_TAG_OVERRIDES[tag];
    if (mapped && mapped !== 'other') {
      addScore(mapped, 16);
    }
  }
  for (const colName of collectionNames) {
    for (const { regex, cat } of EXPLICIT_TAG_OVERRIDE_PATTERNS) {
      if (regex.test(colName)) {
        addScore(cat, 10);
      }
    }
  }

  // 2. Title & Summary keyword matching (highest organic signal)
  for (const [cat, rules] of Object.entries(CATEGORY_TITLE_RULES) as Array<
    [Exclude<RecipeCategoryId, 'other'>, KeywordRule[]]
  >) {
    for (const rule of rules) {
      if (rule.pattern.test(title)) {
        addScore(cat, rule.weight * 2.2);
      }
      if (summary && rule.pattern.test(summary)) {
        addScore(cat, rule.weight * 0.9);
      }
    }
  }

  // 3. Ingredient signals
  if (ingredientsText) {
    for (const [cat, rules] of Object.entries(INGREDIENT_SIGNALS) as Array<
      [Exclude<RecipeCategoryId, 'other'>, KeywordRule[]]
    >) {
      for (const rule of rules) {
        const hits = countRegexMatches(ingredientsText, rule.pattern);
        if (hits > 0) {
          addScore(cat, hits * rule.weight);
        }
      }
    }
  }

  // 4. Culinary disambiguation rules for common edge cases
  // Savory pies (chicken pot pie, shepherd's pie, pizza pie) belong in Dinner, not Baking
  if (/\b(?:pot\s*pie|shepherd'?s?\s*pie|cottage\s*pie|pizza|meat\s*pie|tamale\s*pie)\b/i.test(title)) {
    addScore('dinner', 18);
    addScore('baking', -12);
  }
  // Sweet pies & cobblers clearly belong in Baking even if they mention "crust" or "butter"
  if (
    /\b(?:apple|pumpkin|pecan|cherry|blueberry|peach|lemon|key\s*lime|chocolate|banana\s*cream|strawberry|rhubarb|sweet\s*potato|berry)\s+(?:pie|tart|cobbler|crisp|crumble|galette|cake|muffins?|bread|bars?|cookies?)\b/i.test(
      title
    )
  ) {
    addScore('baking', 16);
  }
  // Garlic bread / cornbread / dinner rolls are sides when explicitly titled as such
  if (/\b(?:garlic\s*bread|cheesy\s*garlic\s*bread|cornbread|dinner\s*rolls?)\b/i.test(title)) {
    addScore('salads-sides', 10);
  }
  // Soup/Stew/Chili titles win over Dinner even when they contain chicken/beef/pasta
  if (/\b(?:soup|stew|chili|chowder|bisque|gumbo|ramen|pho|minestrone|gazpacho)\b/i.test(title)) {
    addScore('soups', 15);
  }
  // Dip / Salsa / Guacamole / Hummus titles win over Sauces/Dinner
  if (/\b(?:dip|guacamole|hummus|bruschetta|crostini|deviled\s*eggs?|nachos?|sliders?|wings?)\b/i.test(title)) {
    addScore('appetizers', 12);
  }
  // Dedicated sauce/dressing/marinade/rub titles (not "Pasta with Pesto Sauce" or "Chicken in Garlic Sauce")
  if (
    /^(?:homemade\s+|easy\s+|classic\s+|best\s+|creamy\s+|spicy\s+|sweet\s+|tangy\s+|quick\s+|fresh\s+)*[a-z\s-]{0,28}\b(?:sauce|dressing|vinaigrette|marinade|glaze|gravy|pesto|chimichurri|aioli|salsa|chutney|rub|seasoning|jam|compote|frosting|buttercream|icing)\s*$/i.test(
      title
    )
  ) {
    if (/\b(?:frosting|buttercream|icing)\b/i.test(title)) {
      addScore('baking', 16);
    } else {
      addScore('sauces', 18);
    }
  }
  // Baking steps signal (preheat oven + flour + sugar + no meat)
  if (
    /\bbake\b/i.test(stepsText) &&
    /\bflour\b/i.test(ingredientsText) &&
    /\bsugar\b/i.test(ingredientsText) &&
    !MEAT_OR_FISH_REGEX.test(fullText)
  ) {
    addScore('baking', 5);
  }
  // Smoothies & Drinks shouldn't accidentally fall into Breakfast unless "smoothie bowl"
  if (/\bsmoothie\b/i.test(title) && !/\bbowl\b/i.test(title)) {
    addScore('drinks', 14);
  }

  // Rank categories
  const ranked = Array.from(scores.entries())
    .filter(([, score]) => score >= 4)
    .sort((a, b) => b[1] - a[1]);

  const topEntry = ranked[0];
  const primaryCategory = topEntry ? getCategoryMeta(topEntry[0]) : getCategoryMeta('other');
  const secondaryCategories = ranked
    .slice(1, 3)
    .filter(([, score]) => score >= 8)
    .map(([id]) => getCategoryMeta(id));

  const confidence: 'high' | 'medium' | 'low' =
    topEntry && topEntry[1] >= 14 ? 'high' : topEntry && topEntry[1] >= 6 ? 'medium' : 'low';

  // Build smart suggested tags
  const suggested: string[] = [];
  const pushTag = (t: string) => {
    const clean = t.trim().toLowerCase().replace(/^#/, '');
    if (clean && !suggested.includes(clean)) {
      suggested.push(clean);
    }
  };

  if (primaryCategory.primaryTag) {
    pushTag(primaryCategory.primaryTag);
  }
  // Add helpful baking sub-tag "dessert" for sweets
  if (
    primaryCategory.id === 'baking' &&
    /\b(?:cookie|brownie|cake|cupcake|pie|tart|cobbler|crisp|cheesecake|fudge|pudding|mousse|tiramisu|ice\s*cream|sweet|chocolate)\b/i.test(
      titleAndSummary
    )
  ) {
    pushTag('dessert');
  }

  for (const rule of AUTO_TAG_RULES) {
    const haystack =
      rule.searchIn === 'titleAndSummary'
        ? titleAndSummary
        : rule.searchIn === 'ingredientsAndTitle'
          ? `${title}\n${ingredientsText}`
          : rule.searchIn === 'stepsAndTitle'
            ? `${title}\n${stepsText}`
            : fullText;

    if (rule.pattern.test(haystack)) {
      pushTag(rule.tag);
    }
  }

  // Quick / weeknight time-based tags
  const totalMinutes = (input.prepMinutes || 0) + (input.cookMinutes || 0);
  if (totalMinutes > 0 && totalMinutes <= 30) {
    pushTag('quick');
  }
  if (
    primaryCategory.id === 'dinner' &&
    totalMinutes > 0 &&
    totalMinutes <= 40 &&
    !suggested.includes('holiday')
  ) {
    pushTag('weeknight');
  }

  // Auto-detect vegetarian for savory main/soup/salad/lunch recipes with substantial ingredients and zero meat/fish
  if (
    ['dinner', 'soups', 'salads-sides', 'lunch'].includes(primaryCategory.id) &&
    ingredientsText.length > 35 &&
    !MEAT_OR_FISH_REGEX.test(fullText)
  ) {
    pushTag('vegetarian');
  }

  return {
    primaryCategory,
    secondaryCategories,
    suggestedTags: suggested.slice(0, 6),
    confidence,
  };
}

export function getRecipePrimaryCategory(
  recipe: Pick<
    Recipe,
    'title' | 'summary' | 'ingredientsText' | 'steps' | 'tags' | 'prepMinutes' | 'cookMinutes'
  >,
  collectionNames?: string[]
): RecipeCategoryMeta {
  return analyzeRecipeForTagsAndGroup({
    title: recipe.title,
    summary: recipe.summary,
    ingredientsText: recipe.ingredientsText,
    steps: recipe.steps,
    tags: recipe.tags,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    collectionNames,
  }).primaryCategory;
}

export interface RecipeCategoryGroup {
  category: RecipeCategoryMeta;
  recipes: Recipe[];
}

export function groupRecipesByCategory(
  recipes: Recipe[],
  collectionNameById?: Map<string, string>
): RecipeCategoryGroup[] {
  const buckets = new Map<RecipeCategoryId, Recipe[]>();

  for (const recipe of recipes) {
    const colNames = collectionNameById
      ? recipe.collections
          .map((id) => collectionNameById.get(id) || '')
          .filter(Boolean)
      : undefined;
    const category = getRecipePrimaryCategory(recipe, colNames);
    const list = buckets.get(category.id) || [];
    list.push(recipe);
    buckets.set(category.id, list);
  }

  const groups: RecipeCategoryGroup[] = [];
  for (const cat of RECIPE_CATEGORIES) {
    const list = buckets.get(cat.id);
    if (list && list.length > 0) {
      groups.push({ category: cat, recipes: list });
    }
  }
  return groups;
}

export function mergeSmartTags(existingTags: string[], suggestedTags: string[], maxTags = 12): string[] {
  const merged = new Set<string>();
  for (const t of existingTags) {
    const clean = t.trim().toLowerCase().replace(/^#/, '');
    if (clean) merged.add(clean);
  }
  for (const t of suggestedTags) {
    if (merged.size >= maxTags) break;
    const clean = t.trim().toLowerCase().replace(/^#/, '');
    if (clean) merged.add(clean);
  }
  return Array.from(merged).slice(0, maxTags);
}
