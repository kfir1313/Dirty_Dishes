import { Ingredient } from '../types/recipe';

const UNICODE_FRACTIONS: Record<string, string> = {
  '0.125': '⅛',
  '0.25': '¼',
  '0.333': '⅓',
  '0.375': '⅜',
  '0.5': '½',
  '0.625': '⅝',
  '0.667': '⅔',
  '0.75': '¾',
  '0.875': '⅞',
};

export function formatQuantity(value: number): string {
  if (value <= 0) return '0';
  const whole = Math.floor(value + 1e-6);
  const frac = value - whole;

  if (frac < 0.04) {
    return String(whole);
  }
  if (frac > 0.96) {
    return String(whole + 1);
  }

  let closestFrac = '';
  let minDiff = 0.05;
  for (const [decStr, sym] of Object.entries(UNICODE_FRACTIONS)) {
    const diff = Math.abs(frac - parseFloat(decStr));
    if (diff < minDiff) {
      minDiff = diff;
      closestFrac = sym;
    }
  }

  if (closestFrac) {
    return whole > 0 ? `${whole} ${closestFrac}` : closestFrac;
  }

  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function formatGrams(grams: number): { value: string; unit: 'g' | 'kg' } {
  if (grams >= 1000) {
    const kg = grams / 1000;
    const formatted = kg >= 10 ? kg.toFixed(1) : kg.toFixed(2).replace(/\.?0+$/, '');
    return { value: formatted, unit: 'kg' };
  }
  if (grams < 10) {
    const rounded = Math.round(grams * 10) / 10;
    return { value: String(rounded), unit: 'g' };
  }
  return { value: String(Math.round(grams)), unit: 'g' };
}

// Canonical unit normalization
export function normalizeUnit(unit: string): string {
  const u = unit.toLowerCase().trim().replace(/\.$/, '');
  const map: Record<string, string> = {
    g: 'g',
    gram: 'g',
    grams: 'g',
    gm: 'g',
    gms: 'g',
    kg: 'kg',
    kilogram: 'kg',
    kilograms: 'kg',
    kilo: 'kg',
    oz: 'oz',
    ounce: 'oz',
    ounces: 'oz',
    lb: 'lb',
    lbs: 'lb',
    pound: 'lb',
    pounds: 'lb',
    mg: 'mg',
    ml: 'ml',
    milliliter: 'ml',
    milliliters: 'ml',
    millilitre: 'ml',
    millilitres: 'ml',
    l: 'l',
    liter: 'l',
    liters: 'l',
    litre: 'l',
    litres: 'l',
    cup: 'cup',
    cups: 'cup',
    c: 'cup',
    tbsp: 'tbsp',
    tbs: 'tbsp',
    tablespoon: 'tbsp',
    tablespoons: 'tbsp',
    t: 'tsp',
    tsp: 'tsp',
    teaspoon: 'tsp',
    teaspoons: 'tsp',
    'fl oz': 'fl oz',
    'fluid ounce': 'fl oz',
    'fluid ounces': 'fl oz',
    pt: 'pint',
    pint: 'pint',
    pints: 'pint',
    qt: 'quart',
    quart: 'quart',
    quarts: 'quart',
    gal: 'gallon',
    gallon: 'gallon',
    gallons: 'gallon',
    stick: 'stick',
    sticks: 'stick',
    pinch: 'pinch',
    pinches: 'pinch',
    dash: 'dash',
    dashes: 'dash',
    clove: 'clove',
    cloves: 'clove',
  };
  return map[u] ?? u;
}

// Volume in US cups (1 cup = 236.588 ml)
const VOLUME_TO_CUPS: Record<string, number> = {
  cup: 1,
  tbsp: 1 / 16,
  tsp: 1 / 48,
  'fl oz': 1 / 8,
  ml: 1 / 236.588,
  l: 1000 / 236.588,
  pint: 2,
  quart: 4,
  gallon: 16,
};

const WEIGHT_TO_GRAMS: Record<string, number> = {
  g: 1,
  kg: 1000,
  mg: 0.001,
  oz: 28.3495,
  lb: 453.592,
};

// Culinary density table: grams per US cup
const DENSITY_GRAMS_PER_CUP: Array<[RegExp, number]> = [
  // Flours & Starches
  [/cake flour/i, 114],
  [/pastry flour/i, 114],
  [/bread flour/i, 127],
  [/almond flour|almond meal/i, 96],
  [/coconut flour/i, 112],
  [/whole wheat flour|whole-wheat flour/i, 120],
  [/semolina/i, 167],
  [/cornmeal/i, 138],
  [/cornstarch|corn starch|cornflour/i, 128],
  [/cocoa powder|cacao powder/i, 85],
  [/flour/i, 120],

  // Sugars & Syrups
  [/powdered sugar|confectioners|icing sugar/i, 120],
  [/brown sugar/i, 213],
  [/coconut sugar|turbinado|demerara/i, 195],
  [/sugar|granulated/i, 200],
  [/honey/i, 340],
  [/maple syrup|corn syrup|agave|golden syrup/i, 315],
  [/molasses|treacle/i, 340],

  // Fats & Dairy
  [/butter|ghee|margarine/i, 227],
  [/olive oil|vegetable oil|canola oil|avocado oil|coconut oil|sesame oil|oil/i, 218],
  [/parmesan|pecorino/i, 90],
  [/mozzarella|cheddar|cheese/i, 113],
  [/cream cheese|mascarpone|ricotta/i, 225],
  [/sour cream|yogurt|greek yogurt|heavy cream|whipping cream|half and half/i, 240],
  [/buttermilk|milk|almond milk|oat milk|soy milk|coconut milk/i, 244],

  // Pantry & Grains
  [/rolled oats|oats|oatmeal/i, 90],
  [/panko/i, 60],
  [/breadcrumbs|bread crumbs/i, 108],
  [/quinoa/i, 170],
  [/couscous/i, 173],
  [/rice/i, 185],
  [/peanut butter|almond butter|tahini|nutella/i, 258],
  [/chocolate chips/i, 170],
  [/raisins|cranberries|dried/i, 145],
  [/walnuts|pecans|almonds|cashews|hazelnuts|pistachios|peanuts|nuts/i, 120],
  [/chia seeds|flax|sesame seeds|sunflower seeds|pumpkin seeds/i, 140],

  // Leaveners & Salt & Spices
  [/baking powder/i, 192],
  [/baking soda|bicarbonate/i, 220],
  [/kosher salt|sea salt|flaky salt/i, 240],
  [/salt/i, 288],
  [/yeast/i, 150],
  [/cinnamon|paprika|cumin|turmeric|chili powder|garlic powder|onion powder|ginger|nutmeg|oregano|thyme|basil|pepper/i, 110],

  // Sauces & Liquids
  [/tomato paste/i, 262],
  [/tomato|marinara|passata|salsa/i, 245],
  [/soy sauce|tamari|fish sauce|worcestershire/i, 255],
  [/vinegar/i, 240],
  [/water|broth|stock|wine|beer|coffee|juice|espresso/i, 237],

  // Produce
  [/spinach|arugula|kale|parsley|cilantro|basil|mint|herbs/i, 30],
  [/blueberries|raspberries|strawberries|blackberries|berries/i, 145],
  [/onion|shallot|celery|carrot|bell pepper|mushroom|zucchini/i, 150],
];

function getDensityGramsPerCup(item: string): { gramsPerCup: number; isEstimated: boolean } {
  for (const [pattern, density] of DENSITY_GRAMS_PER_CUP) {
    if (pattern.test(item)) {
      return { gramsPerCup: density, isEstimated: false };
    }
  }
  return { gramsPerCup: 237, isEstimated: true };
}

export interface ConvertedDisplay {
  quantityText: string;
  unitText: string;
  isConverted: boolean;
  isEstimated: boolean;
  originalHint?: string;
}

export function formatIngredientMeasurement(
  ing: Ingredient,
  scale: number,
  mode: 'original' | 'metric'
): ConvertedDisplay {
  if (ing.quantity === null) {
    return {
      quantityText: '',
      unitText: ing.unit || '',
      isConverted: false,
      isEstimated: false,
    };
  }

  const scaledQty = ing.quantity * scale;
  const scaledMax = ing.quantityMax ? ing.quantityMax * scale : null;
  const normUnit = normalizeUnit(ing.unit);

  const origQtyStr = scaledMax
    ? `${formatQuantity(scaledQty)}–${formatQuantity(scaledMax)}`
    : formatQuantity(scaledQty);

  if (mode === 'original') {
    return {
      quantityText: origQtyStr,
      unitText: ing.unit,
      isConverted: false,
      isEstimated: false,
    };
  }

  // Metric (grams / kg) mode
  if (normUnit in WEIGHT_TO_GRAMS) {
    const gMin = scaledQty * WEIGHT_TO_GRAMS[normUnit];
    if (scaledMax) {
      const gMax = scaledMax * WEIGHT_TO_GRAMS[normUnit];
      const fMin = formatGrams(gMin);
      const fMax = formatGrams(gMax);
      return {
        quantityText: `${fMin.value}–${fMax.value}`,
        unitText: fMax.unit,
        isConverted: normUnit !== 'g' && normUnit !== 'kg',
        isEstimated: false,
        originalHint: `${origQtyStr} ${ing.unit}`.trim(),
      };
    }
    const f = formatGrams(gMin);
    return {
      quantityText: f.value,
      unitText: f.unit,
      isConverted: normUnit !== 'g' && normUnit !== 'kg',
      isEstimated: false,
      originalHint: normUnit !== 'g' && normUnit !== 'kg' ? `${origQtyStr} ${ing.unit}`.trim() : undefined,
    };
  }

  if (normUnit === 'stick') {
    const f = formatGrams(scaledQty * 113.4);
    return {
      quantityText: f.value,
      unitText: f.unit,
      isConverted: true,
      isEstimated: false,
      originalHint: `${origQtyStr} ${ing.unit}`.trim(),
    };
  }

  if (normUnit === 'pinch') {
    const f = formatGrams(scaledQty * 0.35);
    return {
      quantityText: f.value,
      unitText: f.unit,
      isConverted: true,
      isEstimated: true,
      originalHint: `${origQtyStr} ${ing.unit}`.trim(),
    };
  }

  if (normUnit === 'dash') {
    const f = formatGrams(scaledQty * 0.6);
    return {
      quantityText: f.value,
      unitText: f.unit,
      isConverted: true,
      isEstimated: true,
      originalHint: `${origQtyStr} ${ing.unit}`.trim(),
    };
  }

  if (normUnit === 'clove') {
    const f = formatGrams(scaledQty * 3.5);
    return {
      quantityText: f.value,
      unitText: f.unit,
      isConverted: true,
      isEstimated: true,
      originalHint: `${origQtyStr} ${ing.unit}`.trim(),
    };
  }

  if (normUnit in VOLUME_TO_CUPS) {
    const cups = scaledQty * VOLUME_TO_CUPS[normUnit];
    const { gramsPerCup, isEstimated } = getDensityGramsPerCup(ing.item);
    const grams = cups * gramsPerCup;
    if (scaledMax) {
      const cupsMax = scaledMax * VOLUME_TO_CUPS[normUnit];
      const fMin = formatGrams(grams);
      const fMax = formatGrams(cupsMax * gramsPerCup);
      return {
        quantityText: `${fMin.value}–${fMax.value}`,
        unitText: fMax.unit,
        isConverted: true,
        isEstimated,
        originalHint: `${origQtyStr} ${ing.unit}`.trim(),
      };
    }
    const f = formatGrams(grams);
    return {
      quantityText: f.value,
      unitText: f.unit,
      isConverted: true,
      isEstimated,
      originalHint: `${origQtyStr} ${ing.unit}`.trim(),
    };
  }

  // Countable common items without unit (e.g. "2 large eggs", "1 medium onion")
  if (!normUnit) {
    const itemLower = ing.item.toLowerCase();
    let perItemGrams: number | null = null;
    if (/\begg\b|\beggs\b/.test(itemLower)) perItemGrams = 50;
    else if (/\begg yolk/.test(itemLower)) perItemGrams = 18;
    else if (/\begg white/.test(itemLower)) perItemGrams = 32;
    else if (/\bbanana/.test(itemLower)) perItemGrams = 118;
    else if (/\bonion/.test(itemLower)) perItemGrams = 150;
    else if (/\bapple/.test(itemLower)) perItemGrams = 180;
    else if (/\bpotato/.test(itemLower)) perItemGrams = 170;
    else if (/\bcarrot/.test(itemLower)) perItemGrams = 61;

    if (perItemGrams !== null) {
      const f = formatGrams(scaledQty * perItemGrams);
      return {
        quantityText: f.value,
        unitText: f.unit,
        isConverted: true,
        isEstimated: true,
        originalHint: `${origQtyStr}×`,
      };
    }
  }

  // Fallback: cannot convert to grams (e.g. "1 bay leaf")
  return {
    quantityText: origQtyStr,
    unitText: ing.unit,
    isConverted: false,
    isEstimated: false,
  };
}

export function convertTemperaturesInText(text: string, target: 'original' | 'F' | 'C'): string {
  if (target === 'original') return text;

  return text.replace(/(\d{2,3})\s*°?\s*(F|C|fahrenheit|celsius)\b/gi, (match, numStr, unitStr) => {
    const val = parseFloat(numStr);
    const isF = /^f/i.test(unitStr);
    if (target === 'C' && isF) {
      const c = Math.round(((val - 32) * 5) / 9 / 5) * 5;
      return `${c}°C`;
    }
    if (target === 'F' && !isF) {
      const f = Math.round(((val * 9) / 5 + 32) / 5) * 5;
      return `${f}°F`;
    }
    return match;
  });
}
