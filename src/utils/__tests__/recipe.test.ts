import { describe, it, expect } from 'vitest';
import { formatIngredientMeasurement, formatGrams, convertTemperaturesInText } from '../units';
import { parseIngredientLine, parseRecipeText } from '../parser';
import { annotateStepWithIngredients } from '../inlineIngredients';

describe('units conversion', () => {
  it('converts cups of flour to grams and scales properly', () => {
    const ing = parseIngredientLine('2 cups all-purpose flour');
    const metric1x = formatIngredientMeasurement(ing, 1, 'metric');
    expect(metric1x.quantityText).toBe('240');
    expect(metric1x.unitText).toBe('g');

    const metric5x = formatIngredientMeasurement(ing, 5, 'metric');
    expect(metric5x.quantityText).toBe('1.2');
    expect(metric5x.unitText).toBe('kg');
  });

  it('converts oz and lb to g/kg', () => {
    const ingOz = parseIngredientLine('8 oz cream cheese');
    const resOz = formatIngredientMeasurement(ingOz, 1, 'metric');
    expect(resOz.quantityText).toBe('227');
    expect(resOz.unitText).toBe('g');

    const ingLb = parseIngredientLine('2.5 lbs potatoes');
    const resLb = formatIngredientMeasurement(ingLb, 1, 'metric');
    expect(resLb.quantityText).toBe('1.13');
    expect(resLb.unitText).toBe('kg');
  });

  it('formats >= 1000g as kg', () => {
    expect(formatGrams(1000)).toEqual({ value: '1', unit: 'kg' });
    expect(formatGrams(1250)).toEqual({ value: '1.25', unit: 'kg' });
    expect(formatGrams(500)).toEqual({ value: '500', unit: 'g' });
  });

  it('converts temperatures in step text', () => {
    expect(convertTemperaturesInText('Bake at 350°F for 20 mins', 'C')).toBe('Bake at 175°C for 20 mins');
    expect(convertTemperaturesInText('Preheat to 200°C', 'F')).toBe('Preheat to 390°F');
  });
});

describe('recipe text parser', () => {
  it('parses a pasted recipe into title, servings, ingredients, and steps with timers', () => {
    const sample = `
Classic Pancakes
Servings: 6
Prep time: 10 mins

Ingredients:
- 1 1/2 cups all-purpose flour
- 2 tbsp granulated sugar
- 1 cup milk
- 1 large egg

Instructions:
1. Whisk flour and sugar together.
2. Add milk and egg, then cook on griddle for 3 minutes per side.
`;
    const recipe = parseRecipeText(sample);
    expect(recipe.title).toBe('Classic Pancakes');
    expect(recipe.servings).toBe(6);
    expect(recipe.prepTime).toBe('10 mins');
    expect(recipe.ingredients).toHaveLength(4);
    expect(recipe.ingredients[0].quantity).toBe(1.5);
    expect(recipe.ingredients[0].unit).toBe('cups');
    expect(recipe.ingredients[0].item).toBe('all-purpose flour');
    expect(recipe.steps).toHaveLength(2);
    expect(recipe.steps[1].timers?.[0].seconds).toBe(180);
  });

  it('strips OCR-mangled bullet points and fixes missing spaces after numbers', () => {
    const lines = [
      'e120 ml (1/2 cup) extra-virgin olive oil',
      'o 60 ml (1/4 cup) fresh lemon juice',
      '¢ 1tsp finely grated lemon zest',
      '¢ 1.5 tsp Dijon mustard',
      '¢ 1small clove garlic, finely grated or minced',
      'e 1/2 cup fresh flat-leaf parsley, finely chopped',
      'e Optional: A pinch of chili flakes for subtle heat',
    ];

    const parsed = lines.map((l) => parseIngredientLine(l));

    expect(parsed[0]).toMatchObject({ quantity: 120, unit: 'ml', item: '(1/2 cup) extra-virgin olive oil' });
    expect(parsed[1]).toMatchObject({ quantity: 60, unit: 'ml', item: '(1/4 cup) fresh lemon juice' });
    expect(parsed[2]).toMatchObject({ quantity: 1, unit: 'tsp', item: 'finely grated lemon zest' });
    expect(parsed[3]).toMatchObject({ quantity: 1.5, unit: 'tsp', item: 'Dijon mustard' });
    expect(parsed[4]).toMatchObject({ quantity: 1, unit: '', item: 'small clove garlic', notes: 'finely grated or minced' });
    expect(parsed[5]).toMatchObject({ quantity: 0.5, unit: 'cup', item: 'fresh flat-leaf parsley', notes: 'finely chopped' });
    expect(parsed[6]).toMatchObject({ quantity: null, item: 'Optional: A pinch of chili flakes for subtle heat' });
  });

  it('generates a suitable title and subtitle when no explicit title is provided', () => {
    const raw = `
This makes about 1 cup (240 ml)—plenty for 6–8 guests to spoon generously over the beef and flatbread.
Prep: 10 min | Yield: ~1 cup
Ingredients
• 120 ml (1/2 cup) extra-virgin olive oil
• 60 ml (1/4 cup) fresh lemon juice
• 1.5 tsp Dijon mustard
• 1 small clove garlic, minced
• 1/2 cup fresh flat-leaf parsley, finely chopped
Instructions
1. Whisk together the lemon juice, Dijon mustard, garlic, and olive oil until emulsified into a sauce.
`;
    const recipe = parseRecipeText(raw, 'image');
    expect(recipe.title).toBe('Lemon, Garlic & Dijon Sauce');
    expect(recipe.description).toContain('This makes about 1 cup');
    expect(recipe.prepTime).toBe('10 min');
    expect(recipe.servings).toBe(1);
    expect(recipe.servingsLabel).toBe('cup');
    expect(recipe.tags?.length).toBeGreaterThanOrEqual(3);
    expect(recipe.tags?.length).toBeLessThanOrEqual(6);
    expect(recipe.tags).toContain('Sauce');
    expect(recipe.tags).toContain('Citrus');
    expect(recipe.tags).toContain('No-Cook');
    expect(recipe.tags).not.toContain('Beef');
  });

  it('extracts guest range when no volume/weight yield is given', () => {
    const raw = `
Herb Roasted Chicken
Serves 6-8 guests
Ingredients:
- 1 whole chicken
Instructions:
1. Roast until golden.
`;
    const recipe = parseRecipeText(raw);
    expect(recipe.servings).toBe(7);
    expect(recipe.servingsLabel).toBe('guests');
  });

  it('annotates step text with scaled inline ingredient quantities', () => {
    const ingredients = [
      parseIngredientLine('120 ml extra-virgin olive oil'),
      parseIngredientLine('60 ml fresh lemon juice'),
      parseIngredientLine('1.5 tsp Dijon mustard'),
    ];
    const segments = annotateStepWithIngredients(
      'Whisk the lemon juice and Dijon mustard, then drizzle in the olive oil.',
      ingredients,
      2,
      'original'
    );
    const annotated = segments.map((s) => (s.qty ? `${s.text} [${s.qty}]` : s.text)).join('');
    expect(annotated).toBe(
      'Whisk the lemon juice [120 ml] and Dijon mustard [3 tsp], then drizzle in the olive oil [240 ml].'
    );
  });

  it('merges wrapped step lines and extracts tips separately', () => {
    const raw = `
Instructions
1. Whisk the base: In a medium bowl, whisk together the lemon juice, lemon zest, Dijon
mustard, garlic, dried oregano, salt, and black pepper until smooth.
2. Emulsify: Slowly drizzle in the olive oil in a thin, steady stream while whisking constantly
until the mixture thickens into a glossy, opaque sauce. (Jar shortcut: combine everything
except the fresh herbs in a jar with a tight lid and shake vigorously for 20 seconds.)
3. Fold in the herbs: Stir in the chopped parsley and mint.
`;
    const recipe = parseRecipeText(raw, 'image');
    expect(recipe.steps).toHaveLength(3);
    expect(recipe.steps[0].text).toContain('Dijon mustard, garlic');
    expect(recipe.steps[1].text).toBe(
      'Emulsify: Slowly drizzle in the olive oil in a thin, steady stream while whisking constantly until the mixture thickens into a glossy, opaque sauce.'
    );
    expect(recipe.steps[1].tip).toBe(
      'Jar shortcut: combine everything except the fresh herbs in a jar with a tight lid and shake vigorously for 20 seconds.'
    );
    expect(recipe.steps[1].timers?.[0].seconds).toBe(20);
  });

  it('handles recipes with no Ingredients header, group subheaders, and circled step markers', () => {
    const raw = `
Prep: 20 min | Cook: 3.5 hrs | Serves: 6–8
The Beef & Aromatics
«1.5-1.8 kg bone-in beef short ribs (or beef chuck roast, cut into 3-4 large chunks)
+ 2 tbsp olive oil
• 6 cloves garlic, smashed
The Braising Liquid & Spices
«250 ml (1 cup) dry red wine
+ 1 tbsp dried Greek oregano
+ Salt and freshly cracked black pepper
① Sear the beef
10-12 minutes
Preheat your oven to 150°C (300°F). Sear the beef in batches until deeply browned.
② Deglaze and braise
3 to 3.5 hours
Pour in the red wine and cover tightly. Transfer to the oven to braise.
`;
    const recipe = parseRecipeText(raw, 'image');
    expect(recipe.title).toBe('Red Wine, Garlic & Herb Braised Short Ribs');
    expect(recipe.description).toContain('Featuring');
    expect(recipe.description).not.toContain('1.5-1.8 kg');
    expect(recipe.prepTime).toBe('20 min');
    expect(recipe.cookTime).toBe('3.5 hrs');
    expect(recipe.servings).toBe(7);
    expect(recipe.ingredients).toHaveLength(6);
    expect(recipe.ingredients[0].group).toBe('The Beef & Aromatics');
    expect(recipe.ingredients[0].quantity).toBe(1.5);
    expect(recipe.ingredients[3].group).toBe('The Braising Liquid & Spices');
    expect(recipe.ingredients[5].raw).toBe('Salt and freshly cracked black pepper');
    expect(recipe.steps).toHaveLength(2);
    expect(recipe.steps[0].text).toContain('Sear the beef (10-12 minutes): Preheat your oven');
  });
});
