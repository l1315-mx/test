import { extractIngredientKeys } from './ingredients';
import type { RecipeInput } from './types';

export interface StarterCollectionSeed {
  slug: string;
  name: string;
  description: string;
}

export const STARTER_COLLECTIONS: StarterCollectionSeed[] = [
  {
    slug: 'weeknight-30',
    name: 'Weeknight 30-Min',
    description: 'Fast, dependable dinners for busy evenings.',
  },
  {
    slug: 'sunday-table',
    name: 'Sunday Table & Comfort',
    description: 'Slow-simmered favorites and crowd-pleasing bakes.',
  },
];

export interface StarterRecipeSeed {
  data: Omit<RecipeInput, 'collections'>;
  collectionSlugs: string[];
  starterNote: string;
}

function buildSeed(
  partial: Omit<RecipeInput, 'ingredientKeys' | 'collections'>,
  collectionSlugs: string[],
  starterNote: string
): StarterRecipeSeed {
  return {
    data: {
      ...partial,
      ingredientKeys: extractIngredientKeys(partial.ingredientsText),
    },
    collectionSlugs,
    starterNote,
  };
}

export const STARTER_RECIPES: StarterRecipeSeed[] = [
  buildSeed(
    {
      title: "Grandma's Cast-Iron Skillet Chicken Pot Pie",
      summary:
        'Flaky butter pastry baked straight over a velvety herb-and-chicken filling in one cast-iron skillet.',
      sourceName: 'Grandma Rose',
      sourceUrl: '',
      prepMinutes: 25,
      cookMinutes: 40,
      servings: 6,
      servingsLabel: 'servings',
      ingredientsText: `## For the filling
4 tbsp unsalted butter
1 large yellow onion, finely diced
3 medium carrots, peeled and sliced
2 stalks celery, thinly sliced
3 cloves garlic, minced
1/3 cup all-purpose flour
2 1/2 cups chicken stock, warm
1/2 cup heavy cream
3 cups cooked chicken, shredded or cubed
1 cup frozen peas
1 tbsp fresh thyme leaves
1 tsp kosher salt
1/2 tsp freshly cracked black pepper

## For the crust
1 sheet chilled puff pastry or pie dough
1 large egg, beaten with 1 tbsp milk
1/2 tsp flaky sea salt`,
      steps: [
        'Heat the oven to 400°F (200°C). Melt the butter in a 10-inch cast-iron skillet over medium heat.',
        'Add the onion, carrots, and celery with a pinch of salt and cook for 8 minutes until softened and fragrant.',
        'Stir in the garlic and cook for 1 minute, then sprinkle the flour over the vegetables and cook for 2 minutes, stirring constantly.',
        'Slowly whisk in the warm chicken stock and heavy cream. Simmer for 5 minutes until thickened enough to coat a spoon.',
        'Fold in the chicken, peas, fresh thyme, kosher salt, and black pepper. Remove the skillet from the heat.',
        'Drape the chilled pastry over the skillet, tucking and crimping the edges. Cut 4 vents in the center, brush with egg wash, and scatter flaky salt on top.',
        'Bake for 30 minutes until the crust is deeply golden and the filling is bubbling. Let rest for 10 minutes before serving.',
      ],
      tags: ['dinner', 'comfort', 'chicken', 'one-pan'],
      heroImageUrl: '/recipes/pot-pie.jpg',
      heroMediaId: '',
      scanMediaIds: [],
    },
    ['sunday-table'],
    'Rotisserie chicken works great here on a busy Sunday—just reduce the salt slightly if your stock is salted.'
  ),
  buildSeed(
    {
      title: 'Brown-Butter Sea Salt Chocolate Chip Cookies',
      summary:
        'Toasted nutty brown butter, crinkled crisp edges, gooey dark chocolate puddles, and a hit of flaky sea salt.',
      sourceName: 'Aunt Claire',
      sourceUrl: '',
      prepMinutes: 20,
      cookMinutes: 12,
      servings: 18,
      servingsLabel: 'cookies',
      ingredientsText: `1 cup unsalted butter
1 cup dark brown sugar, packed
1/2 cup granulated sugar
2 large eggs, room temperature
2 tsp pure vanilla extract
2 1/4 cups all-purpose flour
1 tsp baking soda
1 tsp kosher salt
10 oz dark chocolate bars, roughly chopped
1 tsp flaky sea salt, for finishing`,
      steps: [
        'Melt the butter in a light-colored saucepan over medium heat, swirling occasionally for 5 minutes until milk solids turn deep golden brown and smell nutty. Pour into a mixing bowl and cool for 10 minutes.',
        'Whisk the brown sugar and granulated sugar into the warm brown butter until glossy. Beat in the eggs and vanilla for 1 minute until pale.',
        'Fold in the flour, baking soda, and kosher salt just until no dry streaks remain, then fold in the chopped dark chocolate.',
        'Chill the dough for 30 minutes (or overnight for deeper caramel flavor). Meanwhile, heat the oven to 350°F (175°C) and line two baking sheets with parchment.',
        'Scoop 2-tablespoon mounds onto the sheets, leaving 2 inches between cookies.',
        'Bake for 11 minutes until the edges are crisp and golden while the centers still look slightly soft. Tap the pan on the counter once, sprinkle with flaky sea salt, and cool for 5 minutes before transferring.',
      ],
      tags: ['dessert', 'baking', 'cookies', 'chocolate'],
      heroImageUrl: '/recipes/cookies.jpg',
      heroMediaId: '',
      scanMediaIds: [],
    },
    ['sunday-table'],
    'Chilling the dough overnight makes the edges extra lacy. Chopped 70% chocolate bars melt way better than standard chips.'
  ),
  buildSeed(
    {
      title: "Nonna's 20-Minute Lemon Garlic Herb Pasta",
      summary:
        'Bright, silky weeknight spaghetti emulsified with pasta water, toasted garlic slices, lemon zest, and Parmigiano.',
      sourceName: 'Nonna Lucia',
      sourceUrl: '',
      prepMinutes: 5,
      cookMinutes: 15,
      servings: 4,
      servingsLabel: 'servings',
      ingredientsText: `1 lb spaghetti or linguine
1/3 cup extra-virgin olive oil
5 cloves garlic, thinly sliced
1/4 tsp crushed red pepper flakes
2 lemons, finely zested and juiced
1 cup Parmigiano-Reggiano, finely grated
1/2 cup fresh flat-leaf parsley, finely chopped
3 tbsp unsalted butter
1 tsp freshly cracked black pepper`,
      steps: [
        'Bring a large pot of generously salted water to a boil and cook the spaghetti for 9 minutes until just shy of al dente. Reserve 1 1/2 cups of starchy pasta water before draining.',
        'While the pasta cooks, warm the olive oil in a wide skillet over medium-low heat. Add the sliced garlic and red pepper flakes and gently sizzle for 3 minutes until the edges turn pale gold—do not brown.',
        'Add the drained pasta directly to the skillet along with the butter, lemon zest, and 3/4 cup of the reserved pasta water.',
        'Toss vigorously over medium heat for 2 minutes, adding more pasta water a splash at a time until a glossy sauce coats every strand.',
        'Remove from heat and stir in the lemon juice, grated Parmigiano, chopped parsley, and plenty of black pepper. Serve immediately.',
      ],
      tags: ['dinner', 'pasta', 'vegetarian', 'quick'],
      heroImageUrl: '/recipes/lemon-pasta.jpg',
      heroMediaId: '',
      scanMediaIds: [],
    },
    ['weeknight-30'],
    'Save more pasta water than you think you need—that starch is what turns the olive oil and lemon into a creamy glaze.'
  ),
  buildSeed(
    {
      title: 'Maple-Glazed Sheet Pan Salmon & Asparagus',
      summary:
        'Caramelized Dijon-maple salmon roasted alongside crisp asparagus and charred lemon wheels with almost zero cleanup.',
      sourceName: 'Dad',
      sourceUrl: '',
      prepMinutes: 10,
      cookMinutes: 15,
      servings: 4,
      servingsLabel: 'servings',
      ingredientsText: `4 salmon fillets, skin-on (about 6 oz each)
1 bunch asparagus, woody ends trimmed
1 lemon, thinly sliced into rounds
2 tbsp pure maple syrup
1 tbsp Dijon mustard
1 tbsp soy sauce
2 cloves garlic, grated
2 tbsp olive oil
2 tbsp fresh dill, chopped
1/2 tsp kosher salt`,
      steps: [
        'Heat the oven to 425°F (220°C) and line a rimmed sheet pan with parchment paper.',
        'Whisk together the maple syrup, Dijon mustard, soy sauce, and grated garlic in a small bowl.',
        'Toss the asparagus and lemon slices on one side of the sheet pan with 1 tablespoon olive oil and a pinch of salt.',
        'Pat the salmon fillets dry, place skin-side down on the other side of the pan, brush with the remaining olive oil, and spoon the maple-Dijon glaze generously over the tops.',
        'Roast for 12 minutes until the salmon flakes easily with a fork and the glaze is bubbling and caramelized. Switch to broil for 2 minutes if you want deeper char on the lemons.',
        'Scatter fresh dill over the platter and serve right away.',
      ],
      tags: ['dinner', 'seafood', 'sheet-pan', 'quick', 'gluten-free'],
      heroImageUrl: '/recipes/salmon.jpg',
      heroMediaId: '',
      scanMediaIds: [],
    },
    ['weeknight-30'],
    'Works equally well with green beans or broccolini when asparagus is out of season.'
  ),
];
