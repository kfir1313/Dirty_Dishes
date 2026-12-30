import express from 'express';
import cors from 'cors';
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deleteMealGroup,
  deleteRecipe,
  listMealGroups,
  listRecipes,
  upsertMealGroup,
  upsertRecipe,
} from './db.ts';
import type { MealGroup, Recipe } from '../src/types/recipe';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

app.use(cors());
app.use(express.json({ limit: '20mb' }));

function formatIsoDuration(iso?: string): string | undefined {
  if (!iso || typeof iso !== 'string') return undefined;
  const match = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return iso;
  const days = match[1] ? parseInt(match[1], 10) : 0;
  const hours = match[2] ? parseInt(match[2], 10) : 0;
  const mins = match[3] ? parseInt(match[3], 10) : 0;
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours} hr${hours > 1 ? 's' : ''}`);
  if (mins) parts.push(`${mins} min${mins > 1 ? 's' : ''}`);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function decodeHtmlEntities(str: string): string {
  return cheerio.load(`<span>${str}</span>`).text().trim();
}

function findRecipeJsonLd(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeJsonLd(item);
      if (found) return found;
    }
    return null;
  }

  const obj = node as Record<string, unknown>;
  const typeVal = obj['@type'];
  const types = Array.isArray(typeVal) ? typeVal : [typeVal];
  if (types.some((t) => typeof t === 'string' && t.toLowerCase().includes('recipe'))) {
    return obj;
  }

  if (obj['@graph']) {
    return findRecipeJsonLd(obj['@graph']);
  }

  return null;
}

function extractInstructions(raw: unknown): Array<{ text: string; group?: string }> {
  if (!raw) return [];
  if (typeof raw === 'string') {
    return raw
      .split(/\r?\n+/)
      .map((s) => decodeHtmlEntities(s.trim()))
      .filter(Boolean)
      .map((text) => ({ text }));
  }

  if (Array.isArray(raw)) {
    const out: Array<{ text: string; group?: string }> = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        const clean = decodeHtmlEntities(item.trim());
        if (clean) out.push({ text: clean });
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const typeStr = String(obj['@type'] || '').toLowerCase();
        if (typeStr.includes('howtosection') && Array.isArray(obj.itemListElement)) {
          const groupName = typeof obj.name === 'string' ? decodeHtmlEntities(obj.name) : undefined;
          for (const sub of obj.itemListElement) {
            if (typeof sub === 'string') {
              out.push({ text: decodeHtmlEntities(sub), group: groupName });
            } else if (sub && typeof sub === 'object') {
              const subObj = sub as Record<string, unknown>;
              const txt = String(subObj.text || subObj.name || '').trim();
              if (txt) out.push({ text: decodeHtmlEntities(txt), group: groupName });
            }
          }
        } else {
          const txt = String(obj.text || obj.name || '').trim();
          if (txt) out.push({ text: decodeHtmlEntities(txt) });
        }
      }
    }
    return out;
  }
  return [];
}

function extractImageUrl(img: unknown): string | undefined {
  if (!img) return undefined;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return extractImageUrl(img[0]);
  if (typeof img === 'object') {
    const obj = img as Record<string, unknown>;
    if (typeof obj.url === 'string') return obj.url;
  }
  return undefined;
}

function parseServings(yieldVal: unknown): number {
  if (typeof yieldVal === 'number' && yieldVal > 0) return yieldVal;
  const str = Array.isArray(yieldVal) ? String(yieldVal[0] || '') : String(yieldVal || '');
  const m = str.match(/(\d+)/);
  return m ? Math.max(1, parseInt(m[1], 10)) : 4;
}

const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

async function callGeminiWithFallback(
  apiKey: string,
  payload: Record<string, unknown>
): Promise<string> {
  let lastError = 'Gemini API request failed.';

  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20000),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return text;
        lastError = `Gemini (${model}) returned an empty response.`;
        continue;
      }

      const errText = await res.text();
      lastError = `Gemini API error (${model}, ${res.status}): ${errText.slice(0, 200)}`;
      console.warn(lastError);
      // Only fail immediately on invalid API key (401/403); otherwise try next fallback model
      if (res.status === 401 || res.status === 403) {
        throw new Error(lastError);
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Gemini API error (')) {
        if (err.message.includes(', 401)') || err.message.includes(', 403)')) throw err;
        lastError = err.message;
      } else {
        lastError = `Gemini (${model}) request failed: ${err instanceof Error ? err.message : 'timeout'}`;
        console.warn(lastError);
      }
    }
  }

  throw new Error(lastError);
}

async function callGeminiRecipeExtractor(
  apiKey: string,
  parts: Array<Record<string, unknown>>
): Promise<Record<string, unknown>> {
  const prompt = `Extract the recipe into strict JSON with this exact schema:
{
  "title": "string (if no obvious title is in the source, create a concise, appetizing title based on the ingredients and method)",
  "description": "string (a short 1-sentence subtitle summarizing the dish or yield; create one if not present)",
  "servings": number (default 4 if unknown),
  "servingsLabel": "string (e.g. servings, cookies)",
  "prepTime": "string (optional, e.g. 15 mins)",
  "cookTime": "string (optional, e.g. 30 mins)",
  "totalTime": "string (optional)",
  "ingredients": ["string (each ingredient line with quantity, unit, item, and optional notes)"],
  "steps": ["string (each instruction step cleanly written)"],
  "tags": ["pick at most 1 accurate tag per category where applicable: Course (e.g. Dressing, Breakfast, Dessert), Cuisine (e.g. Greek, Chinese), Protein (e.g. Beef, Chicken), Flavor (e.g. Sweet, Savory, Citrus), Diet (e.g. Vegan, Vegetarian), Method (e.g. No-Cook, Quick, Baked)"]
}
Return ONLY valid JSON.`;

  const text = await callGeminiWithFallback(apiKey, {
    contents: [{ parts: [{ text: prompt }, ...parts] }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  });
  return JSON.parse(text) as Record<string, unknown>;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

// --- Persistent Recipes & Meal Groups API ---
app.get('/api/recipes', (_req, res) => {
  try {
    res.json({ recipes: listRecipes() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list recipes.' });
  }
});

app.post('/api/recipes', (req, res) => {
  try {
    const recipe = req.body as Recipe;
    if (!recipe || !recipe.id || !recipe.title) {
      res.status(400).json({ error: 'Invalid recipe payload.' });
      return;
    }
    res.json({ recipe: upsertRecipe(recipe) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save recipe.' });
  }
});

app.put('/api/recipes/:id', (req, res) => {
  try {
    const recipe = { ...(req.body as Recipe), id: req.params.id };
    if (!recipe.title) {
      res.status(400).json({ error: 'Invalid recipe payload.' });
      return;
    }
    res.json({ recipe: upsertRecipe(recipe) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update recipe.' });
  }
});

app.delete('/api/recipes/:id', (req, res) => {
  try {
    deleteRecipe(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete recipe.' });
  }
});

app.get('/api/meal-groups', (_req, res) => {
  try {
    res.json({ mealGroups: listMealGroups() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list meal groups.' });
  }
});

app.post('/api/meal-groups', (req, res) => {
  try {
    const group = req.body as MealGroup;
    if (!group || !group.id || !group.name) {
      res.status(400).json({ error: 'Invalid meal group payload.' });
      return;
    }
    res.json({ mealGroup: upsertMealGroup(group) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save meal group.' });
  }
});

app.put('/api/meal-groups/:id', (req, res) => {
  try {
    const group = { ...(req.body as MealGroup), id: req.params.id };
    if (!group.name) {
      res.status(400).json({ error: 'Invalid meal group payload.' });
      return;
    }
    res.json({ mealGroup: upsertMealGroup(group) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update meal group.' });
  }
});

app.delete('/api/meal-groups/:id', (req, res) => {
  try {
    deleteMealGroup(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete meal group.' });
  }
});

app.post('/api/sync/import-local', (req, res) => {
  try {
    const { recipes: incomingRecipes, mealGroups: incomingGroups } = req.body as {
      recipes?: Recipe[];
      mealGroups?: MealGroup[];
    };
    const existingIds = new Set(listRecipes().map((r) => r.id));
    for (const r of incomingRecipes || []) {
      if (r && r.id && !existingIds.has(r.id)) {
        upsertRecipe(r);
      }
    }
    const existingGroupIds = new Set(listMealGroups().map((g) => g.id));
    for (const g of incomingGroups || []) {
      if (g && g.id && !existingGroupIds.has(g.id)) {
        upsertMealGroup(g);
      }
    }
    res.json({ recipes: listRecipes(), mealGroups: listMealGroups() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to sync local data.' });
  }
});

app.post('/api/extract-url', async (req, res) => {
  try {
    const { url } = req.body as { url?: string };
    if (!url || !/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: 'Please provide a valid http:// or https:// URL.' });
      return;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
    } catch (fetchErr) {
      const isTimeout = fetchErr instanceof Error && (fetchErr.name === 'TimeoutError' || fetchErr.name === 'AbortError');
      res.status(504).json({
        error: isTimeout
          ? 'The recipe website took too long to respond (15s timeout). Try copying & pasting the recipe text instead.'
          : 'Could not reach that URL. Try copying & pasting the recipe text instead.',
      });
      return;
    }

    if (!response.ok) {
      res.status(502).json({
        error: `Could not fetch URL (status ${response.status}). The site may block automated requests — try copying & pasting the recipe text instead.`,
      });
      return;
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    // 1. Try JSON-LD schema.org/Recipe
    let recipeJsonLd: Record<string, unknown> | null = null;
    $('script[type="application/ld+json"]').each((_idx, el) => {
      if (recipeJsonLd) return;
      try {
        const rawJson = $(el).html();
        if (!rawJson) return;
        const parsed = JSON.parse(rawJson);
        const found = findRecipeJsonLd(parsed);
        if (found) recipeJsonLd = found;
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    });

    if (recipeJsonLd) {
      const r = recipeJsonLd as Record<string, unknown>;
      const rawIngredients = Array.isArray(r.recipeIngredient)
        ? r.recipeIngredient.map((i) => decodeHtmlEntities(String(i)))
        : [];
      const steps = extractInstructions(r.recipeInstructions);

      res.json({
        source: 'json-ld',
        recipe: {
          title: decodeHtmlEntities(String(r.name || $('title').text() || 'Imported Recipe')),
          description: r.description ? decodeHtmlEntities(String(r.description)) : undefined,
          servings: parseServings(r.recipeYield),
          prepTime: formatIsoDuration(r.prepTime as string | undefined),
          cookTime: formatIsoDuration(r.cookTime as string | undefined),
          totalTime: formatIsoDuration(r.totalTime as string | undefined),
          imageUrl: extractImageUrl(r.image),
          ingredients: rawIngredients,
          steps,
          sourceUrl: url,
        },
      });
      return;
    }

    // 2. Fallback: Gemini if API key is available
    const apiKey = (req.headers['x-gemini-api-key'] as string) || process.env.GEMINI_API_KEY;
    $('script, style, nav, footer, header, aside').remove();
    const pageText = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 18000);

    if (apiKey) {
      const aiRecipe = await callGeminiRecipeExtractor(apiKey, [
        { text: `Extract the recipe from this webpage text:\n\n${pageText}` },
      ]);
      res.json({
        source: 'gemini',
        recipe: {
          ...aiRecipe,
          sourceUrl: url,
          steps: Array.isArray(aiRecipe.steps)
            ? aiRecipe.steps.map((s) => ({ text: String(s) }))
            : [],
        },
      });
      return;
    }

    res.status(422).json({
      error:
        'No structured recipe data (JSON-LD) was found on this page. Try pasting the recipe text or adding a Gemini API key in Settings.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract recipe from URL.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/extract-image', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'Missing imageBase64 or mimeType.' });
      return;
    }

    const apiKey = (req.headers['x-gemini-api-key'] as string) || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.json({ needsClientOcr: true });
      return;
    }

    const base64Data = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    try {
      const aiRecipe = await callGeminiRecipeExtractor(apiKey, [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
      ]);

      res.json({
        needsClientOcr: false,
        recipe: {
          ...aiRecipe,
          steps: Array.isArray(aiRecipe.steps)
            ? aiRecipe.steps.map((s) => ({ text: String(s) }))
            : [],
        },
      });
    } catch (aiErr) {
      console.warn('Gemini image extraction failed, falling back to client OCR:', aiErr);
      res.json({ needsClientOcr: true });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract recipe from image.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/extract-text-ai', async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    const apiKey = (req.headers['x-gemini-api-key'] as string) || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.json({ useLocalParser: true });
      return;
    }
    if (!text) {
      res.status(400).json({ error: 'Missing text.' });
      return;
    }

    try {
      const aiRecipe = await callGeminiRecipeExtractor(apiKey, [{ text }]);
      res.json({
        useLocalParser: false,
        recipe: {
          ...aiRecipe,
          steps: Array.isArray(aiRecipe.steps)
            ? aiRecipe.steps.map((s) => ({ text: String(s) }))
            : [],
        },
      });
    } catch (aiErr) {
      console.warn('Gemini text extraction failed, falling back to local parser:', aiErr);
      res.json({ useLocalParser: true });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse text with AI.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/generate-subtitle', async (req, res) => {
  try {
    const { title, ingredients, steps } = req.body as {
      title?: string;
      ingredients?: string[];
      steps?: string[];
    };
    const apiKey = (req.headers['x-gemini-api-key'] as string) || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.json({ useLocalFallback: true });
      return;
    }

    const prompt = `Write a single appetizing, concise 1-sentence recipe subtitle/description (12-22 words, plain text, no quotes) for this recipe:\nTitle: ${title || 'Recipe'}\nIngredients: ${(ingredients || []).slice(0, 12).join(', ')}\nSteps: ${(steps || []).slice(0, 5).join(' ')}`;

    const subtitle = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.5 },
    });
    res.json({ useLocalFallback: false, subtitle });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate subtitle.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/find-recipe-image', async (req, res) => {
  try {
    const { query } = req.body as { query?: string };
    const q = (query || '').trim();
    if (!q) {
      res.status(400).json({ error: 'Please enter a recipe title first.' });
      return;
    }

    const images: string[] = [];
    const seen = new Set<string>();
    const addUrl = (u?: string) => {
      if (u && /^https?:\/\//i.test(u) && !seen.has(u)) {
        seen.add(u);
        images.push(u);
      }
    };

    // 1. Search Wikipedia articles with high-res pageimages
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      q
    )}&gsrlimit=8&prop=pageimages&piprop=thumbnail&pithumbsize=900&format=json`;
    const wikiRes = await fetch(wikiUrl, {
      headers: { 'User-Agent': 'DirtyDishesRecipeApp/1.0' },
    });
    if (wikiRes.ok) {
      const data = (await wikiRes.json()) as {
        query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
      };
      const pages = Object.values(data.query?.pages || {});
      for (const p of pages) {
        addUrl(p.thumbnail?.source);
      }
    }

    // 2. Fallback/supplement with Wikimedia Commons file search
    if (images.length < 4) {
      const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        q
      )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=900&format=json`;
      const commonsRes = await fetch(commonsUrl, {
        headers: { 'User-Agent': 'DirtyDishesRecipeApp/1.0' },
      });
      if (commonsRes.ok) {
        const data = (await commonsRes.json()) as {
          query?: {
            pages?: Record<
              string,
              { imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }
            >;
          };
        };
        const pages = Object.values(data.query?.pages || {});
        for (const p of pages) {
          const info = p.imageinfo?.[0];
          if (info?.mime && /^image\/(jpeg|png|webp)$/i.test(info.mime)) {
            addUrl(info.thumburl || info.url);
          }
        }
      }
    }

    if (images.length === 0) {
      res.status(404).json({ error: `No photos found for "${q}". Try uploading one or simplifying the title.` });
      return;
    }

    res.json({ images });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to search for recipe photo.';
    res.status(500).json({ error: message });
  }
});

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Dirty Dishes Recipe API running on http://0.0.0.0:${PORT}`);
});

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
