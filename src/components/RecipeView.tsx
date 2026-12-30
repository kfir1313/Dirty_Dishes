import React, { useState } from 'react';
import {
  CalendarHeart,
  Check,
  ChefHat,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Lightbulb,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Thermometer,
  Timer,
  Users,
} from 'lucide-react';
import { MealGroup, Recipe, TempUnit, UnitMode } from '../types/recipe';
import { convertTemperaturesInText, formatIngredientMeasurement } from '../utils/units';
import { formatRecipeAsJson, formatRecipeAsMarkdown } from '../utils/exportRecipe';
import { annotateStepWithIngredients } from '../utils/inlineIngredients';
import { CookModeModal } from './CookModeModal';
import { EditRecipeModal } from './EditRecipeModal';

interface RecipeViewProps {
  recipe: Recipe;
  geminiKey: string;
  mealGroups: MealGroup[];
  onToggleRecipeInGroup: (groupId: string, recipeId: string) => void;
  onCreateMealGroup: (name: string, notes?: string, initialRecipeIds?: string[]) => void;
  onUpdateRecipe: (updated: Recipe) => void;
  onStartTimer: (label: string, seconds: number) => void;
}

const SCALE_PRESETS = [0.5, 1, 1.5, 2, 3];

export const RecipeView: React.FC<RecipeViewProps> = ({
  recipe,
  geminiKey,
  mealGroups,
  onToggleRecipeInGroup,
  onCreateMealGroup,
  onUpdateRecipe,
  onStartTimer,
}) => {
  const [unitMode, setUnitMode] = useState<UnitMode>('original');
  const [scale, setScale] = useState<number>(1);
  const [tempUnit, setTempUnit] = useState<TempUnit>('original');
  const [checkedIngredients, setCheckedIngredients] = useState<Set<string>>(new Set());
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [cookModeOpen, setCookModeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [showInlineQty, setShowInlineQty] = useState(false);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const handleExport = async (format: 'markdown' | 'json', action: 'copy' | 'download') => {
    const content =
      format === 'markdown'
        ? formatRecipeAsMarkdown(recipe, scale, unitMode, tempUnit)
        : formatRecipeAsJson(recipe, scale, unitMode, tempUnit);

    if (action === 'copy') {
      await navigator.clipboard.writeText(content);
      setExportFeedback(format === 'markdown' ? 'Copied MD!' : 'Copied JSON!');
      setTimeout(() => setExportFeedback(null), 2000);
    } else {
      const slug = recipe.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recipe';
      const blob = new Blob([content], { type: format === 'markdown' ? 'text/markdown' : 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.${format === 'markdown' ? 'md' : 'json'}`;
      a.click();
      URL.revokeObjectURL(url);
    }
    setExportOpen(false);
  };

  const scaledServings = Math.max(1, Math.round(recipe.servings * scale * 10) / 10);

  const toggleIngredient = (id: string) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleStep = (id: string) => {
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyIngredients = async () => {
    const lines = recipe.ingredients.map((ing) => {
      const d = formatIngredientMeasurement(ing, scale, unitMode);
      const qty = d.quantityText ? `${d.isEstimated ? '~' : ''}${d.quantityText} ` : '';
      const unit = d.unitText ? `${d.unitText} ` : '';
      const notes = ing.notes ? `, ${ing.notes}` : '';
      return `• ${qty}${unit}${ing.item}${notes}`;
    });
    await navigator.clipboard.writeText(`${recipe.title} (${scaledServings} ${recipe.servingsLabel || 'servings'})\n\n${lines.join('\n')}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Recipe Hero Card */}
      <div className="overflow-hidden rounded-3xl border border-[#E8E0D5] bg-white shadow-xs">
        <div className={`grid gap-6 ${recipe.imageUrl ? 'md:grid-cols-[1fr_280px]' : ''}`}>
          <div className="p-6 sm:p-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#FAF7F2] px-3 py-1 text-xs font-semibold tracking-wide text-[#C85A32] uppercase">
                  {recipe.sourceType === 'sample' ? 'Featured Recipe' : `Imported via ${recipe.sourceType}`}
                </span>
                {recipe.sourceUrl && (
                  <a
                    href={recipe.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#6B5E53] hover:text-[#C85A32]"
                  >
                    <span>Original source</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <div className="no-print flex items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setGroupMenuOpen((o) => !o)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      mealGroups.some((g) => g.recipeIds.includes(recipe.id))
                        ? 'border-[#4A7C59]/40 bg-[#4A7C59]/10 text-[#4A7C59]'
                        : 'border-[#E8E0D5] bg-white text-[#4A4038] hover:bg-[#FAF7F2] hover:text-[#1E1915]'
                    }`}
                    title="Add or remove from a meal group"
                  >
                    <CalendarHeart className="h-3.5 w-3.5" />
                    <span>
                      {(() => {
                        const count = mealGroups.filter((g) => g.recipeIds.includes(recipe.id)).length;
                        return count > 0 ? `In ${count} Group${count > 1 ? 's' : ''}` : 'Add to Group';
                      })()}
                    </span>
                  </button>

                  {groupMenuOpen && (
                    <div className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-[#E8E0D5] bg-white p-2 shadow-xl">
                      <div className="px-2.5 py-1 text-[11px] font-bold tracking-wider text-[#6B5E53] uppercase">
                        Meal Groups
                      </div>
                      {mealGroups.length === 0 ? (
                        <p className="px-2.5 py-2 text-xs text-[#6B5E53]">
                          No meal groups yet. Create one below!
                        </p>
                      ) : (
                        <div className="max-h-48 space-y-1 overflow-y-auto py-1">
                          {mealGroups.map((g) => {
                            const included = g.recipeIds.includes(recipe.id);
                            return (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => onToggleRecipeInGroup(g.id, recipe.id)}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                                  included
                                    ? 'bg-[#4A7C59]/10 font-semibold text-[#4A7C59]'
                                    : 'text-[#1E1915] hover:bg-[#FAF7F2]'
                                }`}
                              >
                                <span className="truncate">{g.name}</span>
                                {included && <Check className="h-3.5 w-3.5 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!newGroupName.trim()) return;
                          onCreateMealGroup(newGroupName.trim(), undefined, [recipe.id]);
                          setNewGroupName('');
                        }}
                        className="mt-1.5 flex gap-1.5 border-t border-[#F3ECE2] pt-2"
                      >
                        <input
                          type="text"
                          value={newGroupName}
                          onChange={(e) => setNewGroupName(e.target.value)}
                          placeholder="New group name..."
                          className="min-w-0 flex-1 rounded-lg border border-[#E8E0D5] bg-[#FAF7F2]/60 px-2.5 py-1 text-xs text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-[#C85A32] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#B24D28]"
                        >
                          Add
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E0D5] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A4038] transition hover:bg-[#FAF7F2] hover:text-[#1E1915]"
                  title="Edit title, ingredients, and method"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#C85A32]" />
                  <span>Edit</span>
                </button>
              </div>
            </div>

            <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#1E1915] sm:text-4xl">
              {recipe.title}
            </h1>

            {recipe.description && (
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#6B5E53] sm:text-base">
                {recipe.description}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3 text-xs font-medium text-[#4A4038] sm:text-sm">
              <div className="flex items-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3 py-1.5">
                <Users className="h-4 w-4 text-[#C85A32]" />
                <span>
                  {scaledServings} {recipe.servingsLabel || 'servings'}
                </span>
              </div>
              {recipe.prepTime && (
                <div className="flex items-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3 py-1.5">
                  <Clock className="h-4 w-4 text-[#C85A32]" />
                  <span>Prep: {recipe.prepTime}</span>
                </div>
              )}
              {recipe.cookTime && (
                <div className="flex items-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3 py-1.5">
                  <Clock className="h-4 w-4 text-[#C85A32]" />
                  <span>Cook: {recipe.cookTime}</span>
                </div>
              )}
              {recipe.totalTime && (
                <div className="flex items-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3 py-1.5">
                  <Clock className="h-4 w-4 text-[#C85A32]" />
                  <span>Total: {recipe.totalTime}</span>
                </div>
              )}
            </div>

            {recipe.tags && recipe.tags.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                {recipe.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[#E8E0D5]/80 bg-[#FAF7F2] px-2.5 py-0.5 text-[11px] font-medium text-[#6B5E53]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {recipe.imageUrl && (
            <div className="h-56 w-full md:h-full">
              <img src={recipe.imageUrl} alt={recipe.title} className="h-full w-full object-cover" />
            </div>
          )}
        </div>
      </div>

      {/* Sticky Controls Bar: Units (Grams/kg), Scaling, Temp, Export, Cook Mode */}
      <div className="no-print sticky top-3 z-30 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto rounded-2xl border border-[#E8E0D5] bg-white/95 px-3 py-2.5 shadow-sm backdrop-blur-md lg:overflow-visible">
        {/* Measurement Toggle */}
        <div className="flex shrink-0 items-center gap-1.5">
          <Scale className="hidden h-4 w-4 text-[#C85A32] xl:block" />
          <div className="flex rounded-xl bg-[#FAF7F2] p-0.5">
            <button
              type="button"
              onClick={() => setUnitMode('original')}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                unitMode === 'original' ? 'bg-white text-[#1E1915] shadow-xs' : 'text-[#6B5E53] hover:text-[#1E1915]'
              }`}
            >
              Original
            </button>
            <button
              type="button"
              onClick={() => setUnitMode('metric')}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                unitMode === 'metric' ? 'bg-[#C85A32] text-white shadow-xs' : 'text-[#6B5E53] hover:text-[#1E1915]'
              }`}
            >
              Grams
            </button>
          </div>
        </div>

        {/* Scaling Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex rounded-xl bg-[#FAF7F2] p-0.5">
            {SCALE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setScale(preset)}
                className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold transition ${
                  Math.abs(scale - preset) < 0.01
                    ? 'bg-white text-[#1E1915] shadow-xs'
                    : 'text-[#6B5E53] hover:text-[#1E1915]'
                }`}
              >
                {preset}×
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 rounded-xl border border-[#E8E0D5] bg-white px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => {
                const step = recipe.servings <= 2 ? 0.5 : 1;
                setScale(Math.max(0.25, (scaledServings - step) / recipe.servings));
              }}
              className="rounded-md p-1 text-[#6B5E53] hover:bg-[#FAF7F2]"
              title="Decrease servings"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[54px] whitespace-nowrap text-center text-xs font-semibold text-[#1E1915]">
              {scaledServings} {recipe.servingsLabel === 'servings' ? 'srv' : recipe.servingsLabel || 'srv'}
            </span>
            <button
              type="button"
              onClick={() => {
                const step = recipe.servings <= 2 ? 0.5 : 1;
                setScale((scaledServings + step) / recipe.servings);
              }}
              className="rounded-md p-1 text-[#6B5E53] hover:bg-[#FAF7F2]"
              title="Increase servings"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Temp + Export + Print + Cook Mode */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="hidden items-center gap-0.5 rounded-xl bg-[#FAF7F2] p-0.5 md:flex" title="Oven / cooking temperature">
            <Thermometer className="ml-1 h-3.5 w-3.5 text-[#6B5E53]" />
            {(['original', 'F', 'C'] as TempUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setTempUnit(u)}
                className={`rounded-lg px-1.5 py-1 text-xs font-semibold transition ${
                  tempUnit === u ? 'bg-white text-[#1E1915] shadow-xs' : 'text-[#6B5E53]'
                }`}
              >
                {u === 'original' ? 'Auto' : `°${u}`}
              </button>
            ))}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#E8E0D5] px-2.5 py-1.5 text-xs font-semibold text-[#4A4038] transition hover:bg-[#FAF7F2] hover:text-[#1E1915]"
              title="Export recipe as Markdown or JSON"
            >
              {exportFeedback ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#4A7C59]" />
                  <span className="text-[#4A7C59]">{exportFeedback}</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Export</span>
                </>
              )}
            </button>

            {exportOpen && (
              <div className="absolute right-0 z-50 mt-2 w-52 rounded-2xl border border-[#E8E0D5] bg-white p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => handleExport('markdown', 'copy')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1E1915] hover:bg-[#FAF7F2]"
                >
                  <FileText className="h-4 w-4 text-[#C85A32]" />
                  <span>Copy as Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json', 'copy')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1E1915] hover:bg-[#FAF7F2]"
                >
                  <FileCode2 className="h-4 w-4 text-[#C85A32]" />
                  <span>Copy as JSON</span>
                </button>
                <div className="my-1 border-t border-[#F3ECE2]" />
                <button
                  type="button"
                  onClick={() => handleExport('markdown', 'download')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#6B5E53] hover:bg-[#FAF7F2] hover:text-[#1E1915]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json', 'download')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#6B5E53] hover:bg-[#FAF7F2] hover:text-[#1E1915]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .json</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl border border-[#E8E0D5] p-1.5 text-[#6B5E53] transition hover:bg-[#FAF7F2] hover:text-[#1E1915]"
            title="Print recipe"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setCookModeOpen(true)}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E1915] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#352D27]"
          >
            <ChefHat className="h-3.5 w-3.5 text-[#E88D67]" />
            <span>Cook Mode</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Recipe Layout */}
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* Ingredients Panel */}
        <section className="h-fit rounded-3xl border border-[#E8E0D5] bg-white p-6 shadow-xs lg:sticky lg:top-24">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-[#1E1915]">Ingredients</h2>
            <div className="no-print flex items-center gap-1">
              {checkedIngredients.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedIngredients(new Set())}
                  className="rounded-lg p-1.5 text-xs text-[#6B5E53] hover:bg-[#FAF7F2]"
                  title="Uncheck all"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyIngredients}
                className="flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-medium text-[#4A4038] hover:bg-[#EFE8DD]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#4A7C59]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {unitMode === 'metric' && (
            <p className="mb-4 rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs text-[#6B5E53]">
              Showing weights in <strong>grams / kg</strong> using culinary ingredient densities. Items marked{' '}
              <strong>~</strong> are approximate.
            </p>
          )}

          <ul className="divide-y divide-[#F3ECE2]">
            {recipe.ingredients.map((ing, idx) => {
              const display = formatIngredientMeasurement(ing, scale, unitMode);
              const checked = checkedIngredients.has(ing.id);
              const showGroup = ing.group && (idx === 0 || recipe.ingredients[idx - 1].group !== ing.group);

              return (
                <React.Fragment key={ing.id}>
                  {showGroup && (
                    <li className="pt-4 pb-1 text-xs font-bold tracking-wider text-[#C85A32] uppercase">
                      {ing.group}
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => toggleIngredient(ing.id)}
                      className={`group flex w-full items-start gap-3 py-3 text-left transition ${
                        checked ? 'opacity-45' : ''
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          checked
                            ? 'border-[#4A7C59] bg-[#4A7C59] text-white'
                            : 'border-[#D8CEC0] bg-white group-hover:border-[#C85A32]'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div className={`flex-1 text-sm leading-snug ${checked ? 'line-through' : ''}`}>
                        {(display.quantityText || display.unitText) && (
                          <span className="mr-1.5 font-semibold text-[#1E1915]">
                            {display.isEstimated ? '~' : ''}
                            {display.quantityText} {display.unitText}
                          </span>
                        )}
                        <span className="text-[#2E2722]">{ing.item}</span>
                        {ing.notes && <span className="text-[#7D6F63]">, {ing.notes}</span>}
                        {display.originalHint && (
                          <span className="ml-1.5 text-xs text-[#9C8E82]">({display.originalHint})</span>
                        )}
                      </div>
                    </button>
                  </li>
                </React.Fragment>
              );
            })}
          </ul>
        </section>

        {/* Instructions Panel */}
        <section className="rounded-3xl border border-[#E8E0D5] bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold text-[#1E1915]">Method</h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowInlineQty((v) => !v)}
                className={`no-print inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                  showInlineQty
                    ? 'border-[#C85A32] bg-[#C85A32]/10 text-[#C85A32]'
                    : 'border-[#E8E0D5] bg-[#FAF7F2] text-[#6B5E53] hover:text-[#1E1915]'
                }`}
                title="Show scaled ingredient quantities inline inside each step"
              >
                <Scale className="h-3 w-3" />
                <span>Inline quantities</span>
              </button>
              <span className="text-xs font-medium text-[#6B5E53]">
                {completedSteps.size} of {recipe.steps.length} done
              </span>
            </div>
          </div>

          <ol className="space-y-6">
            {recipe.steps.map((step, idx) => {
              const done = completedSteps.has(step.id);
              const showGroup = step.group && (idx === 0 || recipe.steps[idx - 1].group !== step.group);
              return (
                <React.Fragment key={step.id}>
                  {showGroup && (
                    <li className="pt-2 text-xs font-bold tracking-wider text-[#C85A32] uppercase">
                      {step.group}
                    </li>
                  )}
                  <li
                    className={`rounded-2xl border p-4 transition sm:p-5 ${
                      done
                        ? 'border-[#4A7C59]/30 bg-[#4A7C59]/5'
                        : 'border-[#F0E9DF] bg-[#FAF7F2]/40 hover:border-[#E8E0D5]'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition ${
                          done
                            ? 'bg-[#4A7C59] text-white'
                            : 'bg-[#1E1915] text-white hover:bg-[#C85A32]'
                        }`}
                        title={done ? 'Mark incomplete' : 'Mark step done'}
                      >
                        {done ? <Check className="h-4 w-4" /> : idx + 1}
                      </button>

                      <div className="flex-1 space-y-3">
                        <p
                          className={`text-base leading-relaxed transition ${
                            done ? 'text-[#6B5E53] line-through' : 'text-[#1E1915]'
                          }`}
                        >
                          {(() => {
                            const text = convertTemperaturesInText(step.text, tempUnit);
                            if (!showInlineQty) return text;
                            const segments = annotateStepWithIngredients(text, recipe.ingredients, scale, unitMode);
                            return segments.map((seg, i) =>
                              seg.qty ? (
                                <span key={i}>
                                  {seg.text}{' '}
                                  <span className="inline-block rounded-md bg-[#C85A32]/12 px-1.5 py-0.5 text-xs font-semibold text-[#C85A32]">
                                    {seg.qty}
                                  </span>
                                </span>
                              ) : (
                                <React.Fragment key={i}>{seg.text}</React.Fragment>
                              )
                            );
                          })()}
                        </p>

                        {step.tip && (
                          <div className="flex items-start gap-2 rounded-xl border border-[#F0DFB8] bg-[#FFF8EB] px-3.5 py-2.5 text-xs leading-relaxed text-[#6B4E1B]">
                            <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C88A22]" />
                            <span>{convertTemperaturesInText(step.tip, tempUnit)}</span>
                          </div>
                        )}

                        {step.timers && step.timers.length > 0 && (
                          <div className="no-print flex flex-wrap gap-2">
                            {step.timers.map((t, tIdx) => (
                              <button
                                key={tIdx}
                                type="button"
                                onClick={() => onStartTimer(t.label, t.seconds)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E0D5] bg-white px-3 py-1.5 text-xs font-semibold text-[#C85A32] shadow-2xs transition hover:border-[#C85A32] hover:bg-[#C85A32] hover:text-white"
                              >
                                <Timer className="h-3.5 w-3.5" />
                                <span>Timer: {t.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                </React.Fragment>
              );
            })}
          </ol>
        </section>
      </div>

      {cookModeOpen && (
        <CookModeModal
          recipe={recipe}
          scale={scale}
          unitMode={unitMode}
          tempUnit={tempUnit}
          checkedIngredients={checkedIngredients}
          onToggleIngredient={toggleIngredient}
          onStartTimer={onStartTimer}
          onClose={() => setCookModeOpen(false)}
        />
      )}

      {editOpen && (
        <EditRecipeModal
          recipe={recipe}
          geminiKey={geminiKey}
          onSave={onUpdateRecipe}
          onClose={() => setEditOpen(false)}
        />
      )}
    </div>
  );
};
