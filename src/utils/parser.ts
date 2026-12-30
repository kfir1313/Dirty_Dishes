import { Ingredient, Recipe, RecipeStep, StepTimer } from '../types/recipe';

const UNICODE_FRAC_MAP: Record<string, string> = {
  '½': ' 1/2',
  '⅓': ' 1/3',
  '⅔': ' 2/3',
  '¼': ' 1/4',
  '¾': ' 3/4',
  '⅛': ' 1/8',
  '⅜': ' 3/8',
  '⅝': ' 5/8',
  '⅞': ' 7/8',
  '⅕': ' 1/5',
  '⅖': ' 2/5',
  '⅗': ' 3/5',
  '⅘': ' 4/5',
  '⅙': ' 1/6',
  '⅚': ' 5/6',
};

const KNOWN_UNITS = new Set([
  'g', 'gram', 'grams', 'gm', 'gms',
  'kg', 'kilogram', 'kilograms', 'kilo',
  'mg',
  'oz', 'ounce', 'ounces',
  'lb', 'lbs', 'pound', 'pounds',
  'ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres',
  'l', 'liter', 'liters', 'litre', 'litres',
  'cup', 'cups', 'c',
  'tbsp', 'tbs', 'tablespoon', 'tablespoons',
  'tsp', 'teaspoon', 'teaspoons',
  'pt', 'pint', 'pints',
  'qt', 'quart', 'quarts',
  'gal', 'gallon', 'gallons',
  'stick', 'sticks',
  'pinch', 'pinches',
  'dash', 'dashes',
  'clove', 'cloves',
  'can', 'cans',
  'jar', 'jars',
  'package', 'packages', 'pkg',
  'slice', 'slices',
  'sprig', 'sprigs',
  'bunch', 'bunches',
  'head', 'heads',
  'piece', 'pieces',
]);

function replaceUnicodeFractions(str: string): string {
  let out = str;
  for (const [sym, rep] of Object.entries(UNICODE_FRAC_MAP)) {
    out = out.split(sym).join(rep);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function parseNumberToken(token: string): number | null {
  const clean = token.trim();
  if (/^\d+\s+\d+\/\d+$/.test(clean)) {
    const [whole, frac] = clean.split(/\s+/);
    const [num, den] = frac.split('/').map(Number);
    return den ? Number(whole) + num / den : null;
  }
  if (/^\d+\/\d+$/.test(clean)) {
    const [num, den] = clean.split('/').map(Number);
    return den ? num / den : null;
  }
  if (/^\d+(\.\d+)?$/.test(clean)) {
    return parseFloat(clean);
  }
  return null;
}

function stripOcrBullets(line: string): string {
  let s = line.replace(/^[\s\-–—+*•·‣▪▫◦●○■□◆◇➢➤«»‹›=>]+/, '').trim();
  // Strip OCR-mangled bullet symbols (e.g. ¢, ©, ®, °) before anything
  s = s.replace(/^[¢©®°§¶†‡¤~]+\s*/, '').trim();
  // Strip single-letter OCR bullet artifacts (e.g. "e120 ml", "o 60 ml", "e 1/2 cup", "e Optional:")
  // Avoid stripping "a " before a lowercase word like "a pinch of salt".
  s = s.replace(/^[eocilEO@|](?=\s*[\d½⅓⅔¼¾⅛⅜⅝⅞])/i, '').trim();
  s = s.replace(/^[eocilEO@|]\s+(?=[A-Z][a-z]+:)/, '').trim();
  return s;
}

export function parseIngredientLine(rawLine: string, group?: string): Ingredient {
  const cleaned = stripOcrBullets(rawLine);
  // Insert missing space between digits and letters from OCR (e.g. "1tsp" -> "1 tsp", "1small" -> "1 small")
  const spaced = cleaned.replace(/(\d)([a-zA-Z])/g, '$1 $2');
  const normalized = replaceUnicodeFractions(spaced);

  // Match leading quantity or range: e.g., "1 1/2", "1-2", "1 to 2", "0.5"
  const qtyRegex =
    /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?))?\s*(.*)$/i;
  const match = normalized.match(qtyRegex);

  let quantity: number | null = null;
  let quantityMax: number | null = null;
  let rest = normalized;

  if (match) {
    const q1 = parseNumberToken(match[1]);
    const q2 = match[2] ? parseNumberToken(match[2]) : null;
    if (q1 !== null) {
      quantity = q1;
      quantityMax = q2;
      rest = match[3].trim();
    }
  }

  let unit = '';
  // Check for two-word unit like "fl oz" or "fluid ounces"
  const flOzMatch = rest.match(/^(fl\.?\s*oz\.?|fluid\s+ounces?)\b\.?\s*(.*)$/i);
  if (flOzMatch) {
    unit = 'fl oz';
    rest = flOzMatch[2].trim();
  } else {
    const firstWordMatch = rest.match(/^([a-zA-Z]+\.?)\s+(.*)$/);
    if (firstWordMatch) {
      const candidate = firstWordMatch[1].replace(/\.$/, '').toLowerCase();
      if (KNOWN_UNITS.has(candidate)) {
        unit = firstWordMatch[1].replace(/\.$/, '');
        rest = firstWordMatch[2].trim();
      }
    }
  }

  // Strip leading "of " (e.g. "1 cup of flour" -> "flour")
  rest = rest.replace(/^of\s+/i, '').trim();

  // Split trailing notes after comma or parenthetical
  let item = rest;
  let notes: string | undefined;
  const commaIdx = rest.indexOf(',');
  if (commaIdx > 0) {
    item = rest.slice(0, commaIdx).trim();
    notes = rest.slice(commaIdx + 1).trim();
  }

  return {
    id: crypto.randomUUID(),
    raw: cleaned,
    quantity,
    quantityMax,
    unit,
    item: item || cleaned,
    notes: notes || undefined,
    group,
  };
}

export function extractTimersFromText(text: string): StepTimer[] {
  const timers: StepTimer[] = [];
  const regex =
    /\b(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const val = parseFloat(m[2] || m[1]);
    const unit = m[3].toLowerCase();
    let seconds = val;
    if (unit.startsWith('h')) seconds = Math.round(val * 3600);
    else if (unit.startsWith('m')) seconds = Math.round(val * 60);
    else seconds = Math.round(val);

    if (seconds > 0 && seconds <= 86400) {
      timers.push({
        label: m[0].trim(),
        seconds,
      });
    }
  }
  return timers;
}

function isLikelySentenceOrDescription(line: string): boolean {
  if (line.length > 75) return true;
  if (/[.!]$/.test(line)) return true;
  if (/^(?:this\s+makes|makes\s+about|plenty\s+for|great\s+for|serve\s+with|a\s+simple)/i.test(line)) return true;
  return false;
}

export function generateTitleAndSubtitle(
  ingredients: Ingredient[],
  steps: RecipeStep[],
  existingDescription?: string
): { title: string; subtitle: string } {
  const ingText = ingredients.map((i) => i.item.toLowerCase()).join(' ');
  const stepText = steps.map((s) => s.text.toLowerCase()).join(' ');
  const combined = `${ingText} ${stepText}`;

  // Detect dish type
  let dishType = 'Recipe';
  if (/\bvinaigrette\b/.test(combined)) dishType = 'Vinaigrette';
  else if (/\bdressing\b/.test(combined)) dishType = 'Dressing';
  else if (/\bmarinade\b/.test(combined)) dishType = 'Marinade';
  else if (/\bsauce\b|\bemulsify\b/.test(combined)) dishType = 'Sauce';
  else if (/\bcookie|\bcookies\b/.test(combined)) dishType = 'Cookies';
  else if (/\bcake\b/.test(combined)) dishType = 'Cake';
  else if (/\bmuffin/.test(combined)) dishType = 'Muffins';
  else if (/\bpancake/.test(combined)) dishType = 'Pancakes';
  else if (/\bbread\b|\bloaf\b/.test(combined)) dishType = 'Bread';
  else if (/\bpasta\b|\bspaghetti\b|\bpenne\b|\bfettuccine\b|\bnoodles\b/.test(combined)) dishType = 'Pasta';
  else if (/\bsoup\b|\bbroth\b/.test(combined) && !/\bbraise\b/.test(stepText)) dishType = 'Soup';
  else if (/\bstew\b|\bchili\b/.test(combined)) dishType = 'Stew';
  else if (/\bsalad\b/.test(combined)) dishType = 'Salad';
  else if (/\bsmoothie\b/.test(combined)) dishType = 'Smoothie';
  else if (/\bshort ribs\b/.test(ingText)) dishType = /\bbraise\b/.test(stepText) ? 'Braised Short Ribs' : 'Short Ribs';
  else if (/\bchicken\b/.test(ingText)) dishType = /\broast\b/.test(stepText) ? 'Roast Chicken' : 'Chicken';
  else if (/\bbeef\b|\bsteak\b/.test(ingText)) dishType = /\bbraise\b/.test(stepText) ? 'Braised Beef' : 'Beef';
  else if (/\bsalmon\b|\bfish\b/.test(ingText)) dishType = 'Salmon';
  else if (/\bshrimp\b/.test(ingText)) dishType = 'Shrimp';
  else if (/\btofu\b/.test(ingText)) dishType = 'Tofu';

  // Pick up to 3 notable flavor/ingredient highlights
  const highlightCandidates: Array<[RegExp, string]> = [
    [/\bchocolate\b/, 'Chocolate'],
    [/\bred wine\b/, 'Red Wine'],
    [/\bwhite wine\b/, 'White Wine'],
    [/\blemon\b/, 'Lemon'],
    [/\blime\b/, 'Lime'],
    [/\bgarlic\b/, 'Garlic'],
    [/\bhoney\b/, 'Honey'],
    [/\bmaple\b/, 'Maple'],
    [/\bparmesan\b/, 'Parmesan'],
    [/\bbrown butter\b/, 'Brown Butter'],
    [/\bbutter\b/, 'Butter'],
    [/\bdijon\b/, 'Dijon'],
    [/\boregano\b|\bparsley\b|\bmint\b|\bbasil\b|\bthyme\b|\brosemary\b|\bcilantro\b/, 'Herb'],
    [/\bchili\b|\bjalapeno\b|\bcayenne\b/, 'Spiced'],
    [/\bginger\b/, 'Ginger'],
    [/\bcinnamon\b/, 'Cinnamon'],
    [/\bvanilla\b/, 'Vanilla'],
    [/\bberry\b|\bberries\b|\bblueberry\b|\bstrawberry\b/, 'Berry'],
  ];

  const highlights: string[] = [];
  for (const [pattern, label] of highlightCandidates) {
    if (pattern.test(ingText) && !highlights.includes(label) && label !== dishType) {
      highlights.push(label);
      if (highlights.length === 3) break;
    }
  }

  let title = 'Homemade Recipe';
  if (highlights.length >= 2) {
    const last = highlights[highlights.length - 1];
    const head = highlights.slice(0, -1).join(', ');
    title = `${head} & ${last} ${dishType}`;
  } else if (highlights.length === 1) {
    title = `${highlights[0]} ${dishType}`;
  } else if (dishType !== 'Recipe') {
    title = `Homemade ${dishType}`;
  }

  if (existingDescription) {
    return { title, subtitle: existingDescription };
  }

  const keyItems = ingredients
    .slice(0, 4)
    .map((i) => i.item.replace(/^\([^)]+\)\s*/, '').trim())
    .filter(Boolean);
  const subtitle =
    keyItems.length > 0
      ? `Featuring ${keyItems.join(', ')}${steps.length > 0 ? ` · ${steps.length} simple steps` : ''}.`
      : `${steps.length} simple steps.`;

  return { title, subtitle };
}

export function generateRecipeTags(input: {
  title?: string;
  description?: string;
  ingredients: Ingredient[];
  steps: RecipeStep[];
  prepTime?: string;
  cookTime?: string;
}): string[] {
  const ingText = input.ingredients.map((i) => i.item.toLowerCase()).join(' ');
  const stepText = input.steps.map((s) => s.text.toLowerCase()).join(' ');
  const titleText = (input.title || '').toLowerCase();
  const titleAndIng = `${titleText} ${ingText}`;
  const allText = `${titleText} ${ingText} ${stepText}`;

  const pickFirst = (rules: Array<[RegExp, string]>, text: string): string | null => {
    for (const [re, tag] of rules) {
      if (re.test(text)) return tag;
    }
    return null;
  };

  const tags: string[] = [];
  const pushIf = (tag: string | null) => {
    if (tag && !tags.includes(tag)) tags.push(tag);
  };

  // Category 1: Course / Dish Type (pick 1)
  const course =
    pickFirst(
      [
        [/\bvinaigrette\b|\bdressing\b/, 'Dressing'],
        [/\bsauce\b|\bemulsify\b|\bgravy\b/, 'Sauce'],
        [/\bmarinade\b/, 'Marinade'],
        [/\bpancake|\bwaffle|\bomelet|\bscramble|\bgranola|\boatmeal|\bbreakfast\b|\bbrunch\b/, 'Breakfast'],
        [/\bcookie|\bcake\b|\bbrownie|\bpie\b|\btart\b|\bpudding\b|\bdessert\b/, 'Dessert'],
        [/\bsoup\b|\bbroth\b|\bstew\b|\bchili\b/, 'Soup & Stew'],
        [/\bsalad\b/, 'Salad'],
        [/\bpasta\b|\bspaghetti\b|\bpenne\b|\bfettuccine\b|\bnoodles\b/, 'Pasta'],
        [/\bsmoothie\b|\blemonade\b|\bcocktail\b/, 'Drink'],
      ],
      allText
    ) ||
    ((/\bflour\b|\bbaking powder\b|\bbaking soda\b|\byeast\b/.test(ingText) &&
      /\bpreheat\b|\bbake\b|\boven\b/.test(stepText)) ||
    /\bbaking\b|\bbread\b|\bmuffin|\bscone/.test(titleText)
      ? 'Baking'
      : null);
  pushIf(course);

  // Category 2: Cuisine (pick 1, title + ingredients only)
  const cuisine = pickFirst(
    [
      [/\bgreek\b|\bfeta\b|\btzatziki\b|(\boregano\b.*\blemon\b|\blemon\b.*\boregano\b)/, 'Greek'],
      [/\bitalian\b|\bparmesan\b|\bmozzarella\b|\bmarinara\b|\brisotto\b/, 'Italian'],
      [/\bchinese\b|(\bsoy sauce\b.*\bginger\b|\bginger\b.*\bsoy sauce\b)|\bsesame oil\b|\bhoisin\b/, 'Chinese'],
      [/\bmexican\b|\btaco\b|\bsalsa\b|(\bcilantro\b.*\blime\b|\blime\b.*\bcilantro\b)|\bjalapeno\b/, 'Mexican'],
      [/\bjapanese\b|\bmiso\b|\bmirin\b|\bteriyaki\b|\bdashi\b/, 'Japanese'],
      [/\bindian\b|\bcurry\b|\bturmeric\b|\bgaram masala\b/, 'Indian'],
      [/\bmiddle eastern\b|\btahini\b|\bza'atar\b|\bsumac\b|\bhummus\b/, 'Middle Eastern'],
      [/\bfrench\b|\bdijon\b|\bshallot\b|\btarragon\b/, 'French'],
    ],
    titleAndIng
  );
  pushIf(cuisine);

  // Category 3: Protein (pick 1, title + ingredients only)
  const protein = pickFirst(
    [
      [/\bbeef\b|\bsteak\b|\bground beef\b/, 'Beef'],
      [/\bchicken\b|\bpoultry\b/, 'Chicken'],
      [/\bpork\b|\bbacon\b|\bham\b|\bsausage\b/, 'Pork'],
      [/\bsalmon\b|\bshrimp\b|\btuna\b|\bcod\b|\bfish\b|\bseafood\b/, 'Seafood'],
    ],
    titleAndIng
  );
  pushIf(protein);

  // Category 4: Flavor Profile (pick 1)
  if (input.ingredients.length > 0) {
    const hasSweet = /\bsugar\b|\bhoney\b|\bmaple\b|\bchocolate\b|\bvanilla\b|\bcinnamon\b/.test(ingText);
    const hasSavory = /\bgarlic\b|\bonion\b|\bmustard\b|\bsoy sauce\b|\bsalt\b|\boregano\b|\bolive oil\b/.test(ingText);
    if (hasSweet && !hasSavory) {
      pushIf('Sweet');
    } else if (/\bchili\b|\bcayenne\b|\bjalapeno\b|\bhot sauce\b|\bred pepper flakes\b/.test(ingText)) {
      pushIf('Spicy');
    } else if (/\blemon\b|\blime\b|\borange\b/.test(ingText)) {
      pushIf('Citrus');
    } else if (/\bparsley\b|\bmint\b|\bbasil\b|\boregano\b|\bcilantro\b|\bthyme\b|\brosemary\b/.test(ingText)) {
      pushIf('Herby');
    } else if (/\bgarlic\b/.test(ingText)) {
      pushIf('Garlicky');
    } else if (hasSavory) {
      pushIf('Savory');
    }
  }

  // Category 5: Diet (pick 1, only when no meat/seafood and ingredients exist)
  if (!protein && input.ingredients.length > 0) {
    if (!/\begg|\bmilk\b|\bbutter\b|\bcream\b|\bcheese\b|\bhoney\b|\byogurt\b/.test(ingText)) {
      pushIf('Vegan');
    } else {
      pushIf('Vegetarian');
    }
  }

  // Category 6: Method / Speed (pick 1)
  if (
    input.steps.length > 0 &&
    !/\bbake\b|\broast\b|\bfry\b|\bboil\b|\bsimmer\b|\bgrill\b|\bsaute\b|\bcook\b/.test(stepText)
  ) {
    pushIf('No-Cook');
  } else if (input.prepTime && !input.cookTime && /\b([1-9]|1[0-9]|20)\s*min/i.test(input.prepTime)) {
    pushIf('Quick');
  } else if (/\bpreheat\b|\bbake\b|\broast\b/.test(stepText)) {
    pushIf('Baked');
  }

  return tags;
}

function extractServingsFromText(text: string): { servings: number; label?: string } | null {
  // 1. Prefer explicit volume/weight yield (e.g. "Yield: ~1 cup", "Makes 2 cups", "Yield: 500 g")
  const yieldMeasurePattern =
    /(?:yields?|makes?)\s*:?\s*(?:about\s+|approx\.?\s*|~\s*)?(\d+(?:\.\d+)?)\s*(cups?|ml|l|liters?|oz|lbs?|pounds?|g|grams?|kg)\b/i;
  const ym = text.match(yieldMeasurePattern);
  if (ym) {
    const qty = parseFloat(ym[1]);
    const unitLabel = ym[2].toLowerCase();
    if (qty > 0 && qty <= 5000) {
      return { servings: qty, label: unitLabel };
    }
  }

  // 2. Otherwise match serving/guest/item counts (e.g. "Servings: 6", "for 6-8 guests", "makes 24 cookies")
  const rangePattern =
    /(?:(?:servings?|yields?|serves?|feeds?|makes?|for)\s*:?\s*(?:about\s+|approx\.?\s*|~\s*)?(\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?\s*(guests?|people|persons?|servings?|portions?|cookies?|muffins?|loaves?|slices?)?|(\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?\s+(guests?|people|persons?|servings?|portions?))/gi;

  let m: RegExpExecArray | null;
  while ((m = rangePattern.exec(text)) !== null) {
    const lowStr = m[1] || m[4];
    const highStr = m[2] || m[5];
    const label = (m[3] || m[6] || '').trim().toLowerCase();

    if (!lowStr) continue;

    // Avoid mistaking unlabelled volume/weight numbers for serving counts
    const afterMatch = text.slice(m.index + m[0].length).trim();
    if (/^(?:cup|cups|ml|l|liter|liters|oz|lb|lbs|g|kg|tbsp|tsp)\b/i.test(afterMatch)) {
      continue;
    }

    const low = parseInt(lowStr, 10);
    const high = highStr ? parseInt(highStr, 10) : null;
    const servings = high && high >= low ? Math.round((low + high) / 2) : low;

    if (servings > 0 && servings <= 200) {
      return { servings, label: label || undefined };
    }
  }

  return null;
}

export function extractTipFromStep(text: string): { mainText: string; tip?: string } {
  // Match parenthetical tip/shortcut/note/variation e.g. "(Jar shortcut: ...)" or "(Tip: ...)"
  const parenTipRegex =
    /\s*\(((?:(?:jar|quick|chef'?s?|pro|kitchen|baking|cooking)\s+)?(?:tip|shortcut|note|make-ahead|variation|hint)\s*:\s*[^)]+)\)\s*/i;
  const pm = text.match(parenTipRegex);
  if (pm) {
    const tip = pm[1].trim();
    const mainText = text.replace(pm[0], ' ').replace(/\s+([.,;!?])/g, '$1').replace(/\s+/g, ' ').trim();
    return { mainText, tip };
  }

  // Match trailing sentence starting with "Tip:", "Pro tip:", "Note:", "Shortcut:"
  const trailingTipRegex =
    /(?:^|\s)((?:(?:chef'?s?|pro|quick|jar)\s+)?(?:tip|shortcut|note|make-ahead|variation)\s*:\s*.+)$/i;
  const tm = text.match(trailingTipRegex);
  if (tm && tm.index !== undefined && tm.index > 10) {
    const tip = tm[1].trim();
    const mainText = text.slice(0, tm.index).trim();
    return { mainText, tip };
  }

  return { mainText: text };
}

function looksLikeIngredientLine(line: string): boolean {
  const stripped = stripOcrBullets(line);
  if (/^[\d½⅓⅔¼¾⅛]/.test(stripped)) return true;
  if (/^[-–—+*•·‣▪▫◦●○¢©®°«»‹›=>]\s*/.test(line)) return true;
  if (/^[eocil@|]\s+[A-Za-z]/.test(line) && line.length < 90) return true;
  return false;
}

function isStepStartMarker(line: string): boolean {
  if (/^[①②③④⑤⑥⑦⑧⑨⑩]\s*/.test(line)) return true;
  if (/^\(\d+\)\s+[A-Za-z]/.test(line)) return true;
  if (/^(?:step\s*)?\d+[\.):\-]\s+[A-Za-z]/i.test(line)) {
    // Avoid mistaking "1.5 kg beef" or "2. tbsp oil" for a step
    const afterNum = line.replace(/^(?:step\s*)?\d+[\.):\-]\s*/i, '');
    const firstWord = afterNum.split(/\s+/)[0]?.toLowerCase().replace(/\.$/, '') || '';
    if (!KNOWN_UNITS.has(firstWord)) return true;
  }
  return false;
}

export function parseRecipeText(rawText: string, sourceType: 'text' | 'image' = 'text'): Recipe {
  const rawLines = rawText.split(/\r?\n/).map((l) => l.trim());

  let title = 'Untitled Recipe';
  let description: string | undefined;
  let servings = 4;
  let servingsExplicit = false;
  let servingsLabel = 'servings';
  let prepTime: string | undefined;
  let cookTime: string | undefined;
  let totalTime: string | undefined;

  const ingredients: Ingredient[] = [];
  const rawSteps: Array<{ text: string; tip?: string; group?: string }> = [];

  let section: 'header' | 'ingredients' | 'steps' = 'header';
  let currentGroup: string | undefined;
  let sawBlankInSteps = false;
  let usesStepMarkers = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (!line) {
      if (section === 'steps' && rawSteps.length > 0) {
        sawBlankInSteps = true;
      }
      continue;
    }
    const cleanLine = line.replace(/^#+\s*/, '').trim();

    // Handle multi-field metadata line in header (e.g. "Prep: 20 min | Cook: 3.5 hrs | Serves: 6–8")
    if (section === 'header' && /(?:prep|cook|total|serves?|servings?|yield)/i.test(cleanLine)) {
      const segments = cleanLine
        .split(/\s*[|¦]\s*|\s+(?=(?:prep|cook|total|serves?|servings?|yield)\s*:)/i)
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length > 1) {
        let matchedAny = false;
        for (const seg of segments) {
          const sFound = extractServingsFromText(seg);
          if (sFound) {
            servings = sFound.servings;
            if (sFound.label) servingsLabel = sFound.label;
            servingsExplicit = true;
            matchedAny = true;
          }
          const pMatch = seg.match(/^prep(?:\s*time)?\s*:\s*(.+)$/i);
          if (pMatch) {
            prepTime = pMatch[1].trim();
            matchedAny = true;
          }
          const cMatch = seg.match(/^cook(?:\s*time)?\s*:\s*(.+)$/i);
          if (cMatch) {
            cookTime = cMatch[1].trim();
            matchedAny = true;
          }
          const tMatch = seg.match(/^total(?:\s*time)?\s*:\s*(.+)$/i);
          if (tMatch) {
            totalTime = tMatch[1].trim();
            matchedAny = true;
          }
        }
        if (matchedAny) continue;
      }
    }

    // Detect metadata lines
    if (section === 'header' && /^(?:servings?|yields?|makes?|serves?)\b/i.test(cleanLine)) {
      const sFound = extractServingsFromText(cleanLine);
      if (sFound) {
        servings = sFound.servings;
        if (sFound.label) servingsLabel = sFound.label;
        servingsExplicit = true;
      }
      continue;
    }

    const prepMatch = cleanLine.match(/^prep(?:\s*time)?\s*:\s*(.+)$/i);
    if (prepMatch && section === 'header') {
      prepTime = prepMatch[1].trim();
      continue;
    }

    const cookMatch = cleanLine.match(/^cook(?:\s*time)?\s*:\s*(.+)$/i);
    if (cookMatch && section === 'header') {
      cookTime = cookMatch[1].trim();
      continue;
    }

    const totalMatch = cleanLine.match(/^total(?:\s*time)?\s*:\s*(.+)$/i);
    if (totalMatch && section === 'header') {
      totalTime = totalMatch[1].trim();
      continue;
    }

    // Section headers
    if (/^(?:ingredients?|what you(?:'ll)? need)\s*:?$/i.test(cleanLine)) {
      section = 'ingredients';
      currentGroup = undefined;
      continue;
    }

    if (/^(?:instructions?|directions?|method|steps?|preparation)\s*:?$/i.test(cleanLine)) {
      section = 'steps';
      currentGroup = undefined;
      continue;
    }

    // Header parsing: look ahead for ingredient group subheaders or immediate ingredients
    if (section === 'header') {
      if (looksLikeIngredientLine(cleanLine)) {
        section = 'ingredients';
      } else {
        const nextNonEmpty = rawLines.slice(i + 1).find((l) => l.length > 0) || '';
        const isGroupBeforeIngredients =
          nextNonEmpty &&
          looksLikeIngredientLine(nextNonEmpty) &&
          cleanLine.length < 55 &&
          !/\d/.test(cleanLine) &&
          (/^(?:for\s+the|the)\s+/i.test(cleanLine) || /:$/.test(cleanLine));

        if (isGroupBeforeIngredients) {
          section = 'ingredients';
          currentGroup = cleanLine.replace(/:$/, '').trim();
          continue;
        }

        if (title === 'Untitled Recipe' && !/^\d+[\.)]/.test(cleanLine)) {
          if (isLikelySentenceOrDescription(cleanLine)) {
            description = description ? `${description} ${cleanLine}` : cleanLine;
            if (!servingsExplicit) {
              const sFound = extractServingsFromText(cleanLine);
              if (sFound) {
                servings = sFound.servings;
                if (sFound.label) servingsLabel = sFound.label;
              }
            }
          } else {
            title = cleanLine;
          }
          continue;
        } else {
          if (isLikelySentenceOrDescription(cleanLine)) {
            description = description ? `${description} ${cleanLine}` : cleanLine;
            if (!servingsExplicit) {
              const sFound = extractServingsFromText(cleanLine);
              if (sFound) {
                servings = sFound.servings;
                if (sFound.label) servingsLabel = sFound.label;
              }
            }
          }
          continue;
        }
      }
    }

    // Subsection header inside ingredients/steps (e.g., "For the Sauce:", "The Braising Liquid & Spices")
    if (
      /^(?:for\s+the\s+.+|the\s+.+|.+:)$/i.test(cleanLine) &&
      cleanLine.length < 55 &&
      !/\d/.test(cleanLine) &&
      !looksLikeIngredientLine(cleanLine) &&
      !isStepStartMarker(cleanLine)
    ) {
      currentGroup = cleanLine.replace(/:$/, '').trim();
      continue;
    }

    if (section === 'ingredients') {
      if (isStepStartMarker(cleanLine)) {
        section = 'steps';
      } else {
        ingredients.push(parseIngredientLine(cleanLine, currentGroup));
        continue;
      }
    }

    if (section === 'steps') {
      // Standalone tip line following a step
      const standaloneTipMatch = cleanLine.match(
        /^((?:(?:chef'?s?|pro|quick|jar)\s+)?(?:tip|shortcut|note|make-ahead|variation)\s*:\s*.+)$/i
      );
      if (standaloneTipMatch && rawSteps.length > 0) {
        const last = rawSteps[rawSteps.length - 1];
        last.tip = last.tip ? `${last.tip} ${standaloneTipMatch[1].trim()}` : standaloneTipMatch[1].trim();
        sawBlankInSteps = false;
        continue;
      }

      const isRangeDurationLine =
        /^\d+(?:\.\d+)?\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?\s*(?:hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec)$/i.test(
          cleanLine
        );

      const hasStepMarker = !isRangeDurationLine && (isStepStartMarker(cleanLine) || /^[-*•]\s+/.test(cleanLine));
      if (hasStepMarker) usesStepMarkers = true;

      const stepText = isRangeDurationLine
        ? cleanLine
        : cleanLine
            .replace(/^[①②③④⑤⑥⑦⑧⑨⑩]\s*/, '')
            .replace(/^\(\d+\)\s*/, '')
            .replace(/^(?:step\s*)?\d+[\.):]\s+/i, '')
            .replace(/^[-*•]\s+/, '')
            .trim();
      if (!stepText) continue;

      // Merge standalone duration line (e.g., "10-12 minutes", "3 to 3.5 hours") right after a short step title
      const isDurationSubline =
        rawSteps.length > 0 &&
        /^\d+(?:\.\d+)?(?:\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?)?\s*(?:hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec)$/i.test(
          stepText
        );
      if (isDurationSubline) {
        const last = rawSteps[rawSteps.length - 1];
        last.text = `${last.text} (${stepText}):`;
        sawBlankInSteps = false;
        continue;
      }

      const shouldStartNewStep =
        rawSteps.length === 0 || hasStepMarker || (!usesStepMarkers && sawBlankInSteps);

      if (shouldStartNewStep) {
        rawSteps.push({
          text: stepText,
          group: currentGroup,
        });
      } else {
        // Merge wrapped continuation line into the current step
        const last = rawSteps[rawSteps.length - 1];
        last.text = last.text.endsWith('-')
          ? `${last.text.slice(0, -1)}${stepText}`
          : `${last.text} ${stepText}`;
      }
      sawBlankInSteps = false;
    }
  }

  const steps: RecipeStep[] = rawSteps.map((rs) => {
    const { mainText, tip: extractedTip } = extractTipFromStep(rs.text);
    const tip = rs.tip || extractedTip;
    const combinedForTimers = tip ? `${mainText} ${tip}` : mainText;
    return {
      id: crypto.randomUUID(),
      text: mainText,
      tip,
      group: rs.group,
      timers: extractTimersFromText(combinedForTimers),
    };
  });

  if (title === 'Untitled Recipe') {
    const generated = generateTitleAndSubtitle(ingredients, steps, description);
    title = generated.title;
    description = generated.subtitle;
  }

  const tags = generateRecipeTags({
    title,
    description,
    ingredients,
    steps,
    prepTime,
    cookTime,
  });

  return {
    id: crypto.randomUUID(),
    title,
    description,
    servings,
    servingsLabel,
    prepTime,
    cookTime,
    totalTime,
    sourceType,
    ingredients,
    steps,
    tags,
    createdAt: new Date().toISOString(),
  };
}

export const SAMPLE_RECIPE: Recipe = {
  id: 'sample-chocolate-chip-cookies',
  title: 'Brown Butter Chocolate Chip Cookies',
  description:
    'Crisp, caramelized edges with soft, chewy centers and pools of dark chocolate. Nutty browned butter elevates every bite.',
  servings: 24,
  servingsLabel: 'cookies',
  prepTime: '20 mins',
  cookTime: '12 mins',
  totalTime: '32 mins',
  sourceType: 'sample',
  ingredients: [
    { id: 's1', raw: '1 cup unsalted butter', quantity: 1, unit: 'cup', item: 'unsalted butter' },
    { id: 's2', raw: '1 cup packed dark brown sugar', quantity: 1, unit: 'cup', item: 'dark brown sugar', notes: 'packed' },
    { id: 's3', raw: '1/2 cup granulated sugar', quantity: 0.5, unit: 'cup', item: 'granulated sugar' },
    { id: 's4', raw: '2 large eggs', quantity: 2, unit: '', item: 'large eggs', notes: 'room temperature' },
    { id: 's5', raw: '2 tsp vanilla extract', quantity: 2, unit: 'tsp', item: 'vanilla extract' },
    { id: 's6', raw: '2 1/4 cups all-purpose flour', quantity: 2.25, unit: 'cups', item: 'all-purpose flour' },
    { id: 's7', raw: '1 tsp baking soda', quantity: 1, unit: 'tsp', item: 'baking soda' },
    { id: 's8', raw: '1 tsp kosher salt', quantity: 1, unit: 'tsp', item: 'kosher salt' },
    { id: 's9', raw: '1 1/2 cups dark chocolate chips', quantity: 1.5, unit: 'cups', item: 'dark chocolate chips' },
    { id: 's10', raw: '1/2 tsp flaky sea salt', quantity: 0.5, unit: 'tsp', item: 'flaky sea salt', notes: 'for topping' },
  ],
  steps: [
    {
      id: 'st1',
      text: 'Melt the unsalted butter in a light-colored saucepan over medium heat. Swirl occasionally for 5 minutes until the butter foams, smells nutty, and golden-brown specks appear at the bottom. Pour into a large heatproof bowl and let cool for 10 minutes.',
      timers: [
        { label: '5 minutes', seconds: 300 },
        { label: '10 minutes', seconds: 600 },
      ],
    },
    {
      id: 'st2',
      text: 'Whisk the dark brown sugar and granulated sugar into the cooled brown butter until smooth. Add the eggs one at a time, then whisk in the vanilla extract until glossy.',
      timers: [],
    },
    {
      id: 'st3',
      text: 'Sprinkle the all-purpose flour, baking soda, and kosher salt over the wet ingredients. Fold gently with a spatula until just a few streaks of flour remain, then fold in the dark chocolate chips.',
      timers: [],
    },
    {
      id: 'st4',
      text: 'Preheat your oven to 350°F and line two baking sheets with parchment paper. Scoop 2-tablespoon mounds of dough onto the sheets, spacing them 2 inches apart.',
      timers: [],
    },
    {
      id: 'st5',
      text: 'Bake for 11 minutes until the edges are golden brown and the centers still look slightly soft. Sprinkle immediately with flaky sea salt and cool on the pan for 5 minutes before transferring.',
      timers: [
        { label: '11 minutes', seconds: 660 },
        { label: '5 minutes', seconds: 300 },
      ],
    },
  ],
  tags: ['Dessert', 'Baking', 'Sweet', 'Cookies', 'Vegetarian'],
  createdAt: new Date().toISOString(),
};
