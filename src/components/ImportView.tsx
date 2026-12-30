import React, { useState, useRef } from 'react';
import { Camera, FileText, Link as LinkIcon, Loader2, Sparkles, Upload, AlertCircle } from 'lucide-react';
import { createWorker } from 'tesseract.js';
import { Recipe } from '../types/recipe';
import {
  parseIngredientLine,
  parseRecipeText,
  extractTimersFromText,
  extractTipFromStep,
  generateTitleAndSubtitle,
  generateRecipeTags,
} from '../utils/parser';

interface ImportViewProps {
  geminiKey: string;
  onRecipeCreated: (recipe: Recipe) => void;
  onCancel?: () => void;
}

type Tab = 'url' | 'text' | 'image';

const SAMPLE_TEXT = `Classic Garlic Butter Pasta
Servings: 4
Prep time: 10 mins
Cook time: 15 mins

Ingredients:
- 1 lb spaghetti
- 4 tbsp unsalted butter
- 2 tbsp olive oil
- 5 cloves garlic, thinly sliced
- 1/2 cup grated parmesan
- 1/2 tsp kosher salt
- 1/4 cup fresh parsley, chopped

Instructions:
1. Bring a large pot of salted water to a boil and cook spaghetti for 9 minutes until al dente. Reserve 1/2 cup pasta water.
2. Meanwhile, melt butter and olive oil in a large skillet over medium-low heat. Add garlic and cook for 3 minutes until fragrant and lightly golden.
3. Toss drained pasta into the skillet with parmesan, parsley, salt, and a splash of pasta water until glossy.`;

export const ImportView: React.FC<ImportViewProps> = ({ geminiKey, onRecipeCreated, onCancel }) => {
  const [activeTab, setActiveTab] = useState<Tab>('url');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const buildRecipeFromApiPayload = (
    payload: Record<string, unknown>,
    sourceType: 'url' | 'text' | 'image',
    imageUrl?: string
  ): Recipe => {
    const rawIngredients = Array.isArray(payload.ingredients) ? payload.ingredients : [];
    const rawSteps = Array.isArray(payload.steps) ? payload.steps : [];

    const parsedIngredients = rawIngredients.map((line) => parseIngredientLine(String(line)));
    const parsedSteps = rawSteps.map((s) => {
      const obj = typeof s === 'string' ? { text: s } : (s as { text?: string; group?: string });
      const rawStepText = String(obj.text || '').trim();
      const { mainText, tip } = extractTipFromStep(rawStepText);
      return {
        id: crypto.randomUUID(),
        text: mainText,
        tip,
        group: obj.group,
        timers: extractTimersFromText(tip ? `${mainText} ${tip}` : mainText),
      };
    });

    let title = payload.title ? String(payload.title).trim() : '';
    let description = payload.description ? String(payload.description).trim() : undefined;
    if (!title || /^untitled/i.test(title) || /^imported recipe$/i.test(title)) {
      const generated = generateTitleAndSubtitle(parsedIngredients, parsedSteps, description);
      title = generated.title;
      description = generated.subtitle;
    }

    const apiTags = Array.isArray(payload.tags) ? payload.tags.map((t) => String(t).trim()).filter(Boolean) : [];
    const tags =
      apiTags.length >= 3
        ? apiTags.slice(0, 6)
        : generateRecipeTags({
            title,
            description,
            ingredients: parsedIngredients,
            steps: parsedSteps,
            prepTime: payload.prepTime ? String(payload.prepTime) : undefined,
            cookTime: payload.cookTime ? String(payload.cookTime) : undefined,
          });

    return {
      id: crypto.randomUUID(),
      title,
      description,
      servings: typeof payload.servings === 'number' && payload.servings > 0 ? payload.servings : 4,
      servingsLabel: payload.servingsLabel ? String(payload.servingsLabel) : 'servings',
      prepTime: payload.prepTime ? String(payload.prepTime) : undefined,
      cookTime: payload.cookTime ? String(payload.cookTime) : undefined,
      totalTime: payload.totalTime ? String(payload.totalTime) : undefined,
      sourceType,
      sourceUrl: payload.sourceUrl ? String(payload.sourceUrl) : undefined,
      imageUrl: imageUrl || (payload.imageUrl ? String(payload.imageUrl) : undefined),
      ingredients: parsedIngredients,
      steps: parsedSteps,
      tags,
      createdAt: new Date().toISOString(),
    };
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setLoading(true);
    setStatusMsg('Fetching recipe from URL...');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (geminiKey) headers['x-gemini-api-key'] = geminiKey;

      const res = await fetch('/api/extract-url', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to import URL.');

      onRecipeCreated(buildRecipeFromApiPayload(data.recipe, 'url'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setError(null);
    setLoading(true);
    setStatusMsg('Structuring your recipe...');
    try {
      if (geminiKey) {
        const res = await fetch('/api/extract-text-ai', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-gemini-api-key': geminiKey,
          },
          body: JSON.stringify({ text: text.trim() }),
        });
        const data = await res.json();
        if (res.ok && !data.useLocalParser && data.recipe) {
          onRecipeCreated(buildRecipeFromApiPayload(data.recipe, 'text'));
          return;
        }
      }
      const parsed = parseRecipeText(text.trim(), 'text');
      if (parsed.ingredients.length === 0 && parsed.steps.length === 0) {
        throw new Error('Could not detect ingredients or steps. Try adding "Ingredients:" and "Instructions:" headers.');
      }
      onRecipeCreated(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse recipe text.');
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (PNG, JPG, WEBP).');
      return;
    }
    setError(null);
    setImageMime(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleImageSubmit = async () => {
    if (!imagePreview) return;
    setError(null);
    setLoading(true);
    try {
      setStatusMsg('Analyzing recipe image...');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (geminiKey) headers['x-gemini-api-key'] = geminiKey;

      const res = await fetch('/api/extract-image', {
        method: 'POST',
        headers,
        body: JSON.stringify({ imageBase64: imagePreview, mimeType: imageMime }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to process image.');

      if (!data.needsClientOcr && data.recipe) {
        onRecipeCreated(buildRecipeFromApiPayload(data.recipe, 'image', imagePreview));
        return;
      }

      // Local browser OCR fallback with Tesseract.js
      setStatusMsg('Running on-device OCR (first run downloads language data)...');
      const worker = await createWorker('eng');
      const {
        data: { text: ocrText },
      } = await worker.recognize(imagePreview);
      await worker.terminate();

      if (!ocrText.trim()) {
        throw new Error('Could not read text from this image. Try a clearer photo or add a Gemini API key in Settings.');
      }

      const parsed = parseRecipeText(ocrText, 'image');
      parsed.imageUrl = imagePreview;
      onRecipeCreated(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract recipe from image.');
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-[#E8E0D5] bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#1E1915]">Import a Recipe</h2>
          <p className="mt-1 text-sm text-[#6B5E53]">
            Upload a photo, paste recipe text, or drop in a website link to build a clean, scalable cooking guide.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-[#6B5E53] hover:bg-[#FAF7F2]"
          >
            Cancel
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="mb-6 grid grid-cols-3 gap-2 rounded-xl bg-[#FAF7F2] p-1.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('url');
            setError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
            activeTab === 'url'
              ? 'bg-white text-[#1E1915] shadow-xs'
              : 'text-[#6B5E53] hover:text-[#1E1915]'
          }`}
        >
          <LinkIcon className="h-4 w-4" />
          <span>URL</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('text');
            setError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
            activeTab === 'text'
              ? 'bg-white text-[#1E1915] shadow-xs'
              : 'text-[#6B5E53] hover:text-[#1E1915]'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Text</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('image');
            setError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
            activeTab === 'image'
              ? 'bg-white text-[#1E1915] shadow-xs'
              : 'text-[#6B5E53] hover:text-[#1E1915]'
          }`}
        >
          <Camera className="h-4 w-4" />
          <span>Picture</span>
        </button>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'url' && (
        <form onSubmit={handleUrlSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-[#1E1915]">Recipe Website URL</label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.seriouseats.com/..."
              className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-4 py-3 text-sm text-[#1E1915] placeholder-[#9C8E82] focus:border-[#C85A32] focus:bg-white focus:outline-none"
            />
            <p className="mt-2 text-xs text-[#6B5E53]">
              Strips out ads and life stories automatically using structured recipe metadata.
            </p>
          </div>
          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C85A32] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#B24D28] disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{loading ? statusMsg : 'Create Easy-to-Follow Page'}</span>
          </button>
        </form>
      )}

      {activeTab === 'text' && (
        <form onSubmit={handleTextSubmit} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium text-[#1E1915]">Paste Recipe Text</label>
              <button
                type="button"
                onClick={() => setText(SAMPLE_TEXT)}
                className="text-xs font-medium text-[#C85A32] hover:underline"
              >
                Insert sample text
              </button>
            </div>
            <textarea
              rows={9}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Title\nServings: 4\n\nIngredients:\n- 2 cups flour\n...\n\nInstructions:\n1. Preheat oven...`}
              className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-4 py-3 text-sm text-[#1E1915] placeholder-[#9C8E82] focus:border-[#C85A32] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !text.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C85A32] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#B24D28] disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{loading ? statusMsg : 'Format Recipe'}</span>
          </button>
        </form>
      )}

      {activeTab === 'image' && (
        <div className="space-y-4">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFileChange(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D8CEC0] bg-[#FAF7F2]/60 px-6 py-10 text-center transition hover:border-[#C85A32] hover:bg-[#FAF7F2]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
            {imagePreview ? (
              <div className="space-y-3">
                <img
                  src={imagePreview}
                  alt="Recipe preview"
                  className="mx-auto max-h-64 rounded-xl object-contain shadow-xs"
                />
                <p className="text-xs font-medium text-[#6B5E53]">Click or drop another image to replace</p>
              </div>
            ) : (
              <>
                <div className="mb-3 rounded-full bg-white p-3 shadow-xs">
                  <Upload className="h-6 w-6 text-[#C85A32]" />
                </div>
                <p className="text-sm font-medium text-[#1E1915]">
                  Drop a photo of a cookbook, handwritten card, or screenshot
                </p>
                <p className="mt-1 text-xs text-[#6B5E53]">
                  {geminiKey
                    ? 'Gemini Vision enabled for high-accuracy extraction'
                    : 'Works offline via on-device OCR (or add a Gemini API key in Settings for handwritten notes)'}
                </p>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={loading || !imagePreview}
            onClick={handleImageSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C85A32] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#B24D28] disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{loading ? statusMsg : 'Extract Recipe from Picture'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
