import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Pencil, Plus, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { Recipe } from '../types/recipe';
import {
  extractTimersFromText,
  extractTipFromStep,
  generateRecipeTags,
  generateTitleAndSubtitle,
  parseIngredientLine,
} from '../utils/parser';

interface EditRecipeModalProps {
  recipe: Recipe;
  geminiKey: string;
  onSave: (updated: Recipe) => void;
  onClose: () => void;
}

export const EditRecipeModal: React.FC<EditRecipeModalProps> = ({
  recipe,
  geminiKey,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(recipe.title);
  const [description, setDescription] = useState(recipe.description || '');
  const [servings, setServings] = useState(String(recipe.servings));
  const [servingsLabel, setServingsLabel] = useState(recipe.servingsLabel || 'servings');
  const [tags, setTags] = useState<string[]>(recipe.tags || []);
  const [newTag, setNewTag] = useState('');
  const [generatingSub, setGeneratingSub] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | undefined>(recipe.imageUrl);
  const [foundImages, setFoundImages] = useState<string[]>([]);
  const [foundIdx, setFoundIdx] = useState(0);
  const [searchingImg, setSearchingImg] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [ingredientRows, setIngredientRows] = useState<Array<{ kind: 'group' | 'ingredient'; value: string }>>(() => {
    const rows: Array<{ kind: 'group' | 'ingredient'; value: string }> = [];
    let lastGroup: string | undefined;
    for (const ing of recipe.ingredients) {
      if (ing.group && ing.group !== lastGroup) {
        rows.push({ kind: 'group', value: ing.group });
        lastGroup = ing.group;
      } else if (!ing.group && lastGroup) {
        lastGroup = undefined;
      }
      rows.push({ kind: 'ingredient', value: ing.raw });
    }
    return rows;
  });
  const [stepLines, setStepLines] = useState<string[]>(() =>
    recipe.steps.map((s) => (s.tip ? `${s.text} (${s.tip})` : s.text))
  );

  const buildParsedIngredientsAndSteps = () => {
    const parsedIngredients = [];
    let currentGroup: string | undefined;
    let ingIdx = 0;

    for (const row of ingredientRows) {
      const val = row.value.trim();
      if (!val) continue;
      if (row.kind === 'group') {
        currentGroup = val;
      } else {
        const prev = recipe.ingredients[ingIdx++];
        const parsed = parseIngredientLine(val, currentGroup);
        parsedIngredients.push(prev ? { ...parsed, id: prev.id } : parsed);
      }
    }

    const parsedSteps = stepLines
      .map((line) => line.trim())
      .filter(Boolean)
      .map((rawText, idx) => {
        const prev = recipe.steps[idx];
        const { mainText, tip } = extractTipFromStep(rawText);
        return {
          id: prev?.id || crypto.randomUUID(),
          text: mainText,
          tip,
          group: prev?.group,
          timers: extractTimersFromText(tip ? `${mainText} ${tip}` : mainText),
        };
      });

    return { parsedIngredients, parsedSteps };
  };

  const handleAddTag = () => {
    const cleaned = newTag.trim().replace(/^#+/, '');
    if (!cleaned) return;
    if (!tags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setTags((prev) => [...prev, cleaned]);
    }
    setNewTag('');
  };

  const handleAutoTags = () => {
    const { parsedIngredients, parsedSteps } = buildParsedIngredientsAndSteps();
    setTags(
      generateRecipeTags({
        title,
        description,
        ingredients: parsedIngredients,
        steps: parsedSteps,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
      })
    );
  };

  const handleGenerateSubtitle = async () => {
    setSubError(null);
    setGeneratingSub(true);
    try {
      const { parsedIngredients, parsedSteps } = buildParsedIngredientsAndSteps();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (geminiKey) headers['x-gemini-api-key'] = geminiKey;

      const res = await fetch('/api/generate-subtitle', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title,
          ingredients: parsedIngredients.map((i) => i.raw),
          steps: parsedSteps.map((s) => s.text),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate subtitle.');

      if (!data.useLocalFallback && data.subtitle) {
        setDescription(data.subtitle);
      } else {
        const local = generateTitleAndSubtitle(parsedIngredients, parsedSteps);
        setDescription(local.subtitle);
      }
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Failed to generate subtitle.');
    } finally {
      setGeneratingSub(false);
    }
  };

  const handleUploadImage = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImgError('Please choose an image file (PNG, JPG, WEBP).');
      return;
    }
    setImgError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setImageUrl(reader.result as string);
      setFoundImages([]);
    };
    reader.readAsDataURL(file);
  };

  const handleFindImageOnline = async () => {
    const q = title.trim();
    if (!q) {
      setImgError('Enter a recipe title first to search for a photo.');
      return;
    }
    setImgError(null);
    setSearchingImg(true);
    try {
      const res = await fetch('/api/find-recipe-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not find a photo.');
      const list = Array.isArray(data.images) ? (data.images as string[]) : [];
      if (list.length === 0) throw new Error('No photos found.');
      setFoundImages(list);
      setFoundIdx(0);
      setImageUrl(list[0]);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Failed to search for photo.');
    } finally {
      setSearchingImg(false);
    }
  };

  const handleNextFoundImage = () => {
    if (foundImages.length <= 1) return;
    const next = (foundIdx + 1) % foundImages.length;
    setFoundIdx(next);
    setImageUrl(foundImages[next]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedServings = Math.max(0.25, parseFloat(servings) || recipe.servings);
    const { parsedIngredients, parsedSteps } = buildParsedIngredientsAndSteps();

    onSave({
      ...recipe,
      title: title.trim() || recipe.title,
      description: description.trim() || undefined,
      imageUrl: imageUrl || undefined,
      servings: parsedServings,
      servingsLabel: servingsLabel.trim() || 'servings',
      tags,
      ingredients: parsedIngredients,
      steps: parsedSteps,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#E8E0D5] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8E0D5] px-6 py-4">
          <div className="flex items-center gap-2">
            <Pencil className="h-4 w-4 text-[#C85A32]" />
            <h2 className="font-serif text-xl font-semibold text-[#1E1915]">Edit Recipe</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              form="edit-recipe-form"
              className="rounded-xl bg-[#C85A32] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B24D28] sm:text-sm"
            >
              Save Changes
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#6B5E53] hover:bg-[#FAF7F2]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form id="edit-recipe-form" onSubmit={handleSubmit} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Recipe Photo */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                Recipe Photo
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleUploadImage(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E8E0D5] bg-white px-2.5 py-1 text-xs font-semibold text-[#4A4038] hover:bg-[#FAF7F2]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  disabled={searchingImg}
                  onClick={handleFindImageOnline}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#C85A32] hover:bg-[#EFE8DD] disabled:opacity-50"
                  title="Search online using the recipe title"
                >
                  {searchingImg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>{searchingImg ? 'Searching...' : 'Find Online'}</span>
                </button>
                {foundImages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleNextFoundImage}
                    className="rounded-lg border border-[#E8E0D5] bg-white px-2.5 py-1 text-xs font-semibold text-[#6B5E53] hover:bg-[#FAF7F2]"
                  >
                    Next ({foundIdx + 1}/{foundImages.length})
                  </button>
                )}
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl(undefined);
                      setFoundImages([]);
                    }}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {imageUrl ? (
              <div className="overflow-hidden rounded-2xl border border-[#E8E0D5] bg-[#FAF7F2]">
                <img src={imageUrl} alt={title} className="h-44 w-full object-cover" />
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-[#D8CEC0] bg-[#FAF7F2]/50 py-5 text-xs text-[#6B5E53]">
                <ImageIcon className="h-4 w-4 text-[#9C8E82]" />
                <span>No photo yet — upload one or click Find Online</span>
              </div>
            )}
            {imgError && <p className="mt-1.5 text-xs text-red-600">{imgError}</p>}
          </div>

          {/* Title & Subtitle */}
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm font-medium text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                  Subtitle / Description
                </label>
                <button
                  type="button"
                  disabled={generatingSub}
                  onClick={handleGenerateSubtitle}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#C85A32] transition hover:bg-[#EFE8DD] disabled:opacity-50"
                  title={
                    geminiKey
                      ? 'Generate an appetizing subtitle with Gemini AI'
                      : 'Generate a subtitle (add a Gemini API key in Settings for AI-written copy)'
                  }
                >
                  {generatingSub ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>{generatingSub ? 'Generating...' : 'AI Generate'}</span>
                </button>
              </div>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional short description..."
                className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-3.5 py-2 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
              />
              {subError && <p className="mt-1 text-xs text-red-600">{subError}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                  Yield / Servings
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.25"
                  value={servings}
                  onChange={(e) => setServings(e.target.value)}
                  className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-3.5 py-2 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                  Yield Label
                </label>
                <input
                  type="text"
                  value={servingsLabel}
                  onChange={(e) => setServingsLabel(e.target.value)}
                  placeholder="servings, cup, cookies..."
                  className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-3.5 py-2 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Tags */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                Tags
              </label>
              <button
                type="button"
                onClick={handleAutoTags}
                className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#C85A32] hover:bg-[#EFE8DD]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Auto-tag</span>
              </button>
            </div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E8E0D5] bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#4A4038]"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                    className="rounded-full p-0.5 text-[#9C8E82] hover:bg-black/5 hover:text-[#1E1915]"
                    title={`Remove ${tag}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Add a tag (e.g. Greek, Dressing, Quick)..."
                className="flex-1 rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/40 px-3 py-1.5 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="rounded-xl border border-[#E8E0D5] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#1E1915] hover:bg-[#EFE8DD]"
              >
                Add
              </button>
            </div>
          </div>

          {/* Ingredients & Section Titles */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                Ingredients
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIngredientRows((prev) => [...prev, { kind: 'group', value: '' }])}
                  className="flex items-center gap-1 rounded-lg border border-[#E8E0D5] bg-white px-2.5 py-1 text-xs font-semibold text-[#6B5E53] hover:bg-[#FAF7F2] hover:text-[#1E1915]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Section</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIngredientRows((prev) => [...prev, { kind: 'ingredient', value: '' }])}
                  className="flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#C85A32] hover:bg-[#EFE8DD]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Ingredient</span>
                </button>
              </div>
            </div>
            <div className="space-y-2">
              {ingredientRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  {row.kind === 'group' && (
                    <span className="shrink-0 rounded-md bg-[#C85A32]/12 px-2 py-1 text-[10px] font-bold tracking-wider text-[#C85A32] uppercase">
                      Section
                    </span>
                  )}
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) =>
                      setIngredientRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                      )
                    }
                    placeholder={
                      row.kind === 'group'
                        ? 'e.g. For the Sauce'
                        : 'e.g. 1 cup all-purpose flour'
                    }
                    className={`flex-1 rounded-xl border px-3 py-2 text-sm focus:border-[#C85A32] focus:bg-white focus:outline-none ${
                      row.kind === 'group'
                        ? 'border-[#E8D5C4] bg-[#FFF9F4] font-semibold text-[#C85A32]'
                        : 'border-[#E8E0D5] bg-[#FAF7F2]/40 text-[#1E1915]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setIngredientRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg p-2 text-[#9C8E82] hover:bg-red-50 hover:text-red-600"
                    title={row.kind === 'group' ? 'Remove section title' : 'Remove ingredient'}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Method / Steps */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                Method
              </label>
              <button
                type="button"
                onClick={() => setStepLines((prev) => [...prev, ''])}
                className="flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#C85A32] hover:bg-[#EFE8DD]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Step</span>
              </button>
            </div>
            <div className="space-y-2.5">
              {stepLines.map((step, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1E1915] text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <textarea
                    rows={2}
                    value={step}
                    onChange={(e) =>
                      setStepLines((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder="Describe this step..."
                    className="flex-1 rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/40 px-3 py-2 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setStepLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="mt-1 rounded-lg p-2 text-[#9C8E82] hover:bg-red-50 hover:text-red-600"
                    title="Remove step"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 border-t border-[#E8E0D5] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-[#6B5E53] hover:bg-[#FAF7F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#C85A32] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#B24D28]"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
