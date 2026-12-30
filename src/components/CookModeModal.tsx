import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Lightbulb, ListChecks, Scale, Timer, X } from 'lucide-react';
import { Recipe, TempUnit, UnitMode } from '../types/recipe';
import { convertTemperaturesInText, formatIngredientMeasurement } from '../utils/units';
import { annotateStepWithIngredients } from '../utils/inlineIngredients';

interface CookModeModalProps {
  recipe: Recipe;
  scale: number;
  unitMode: UnitMode;
  tempUnit: TempUnit;
  checkedIngredients: Set<string>;
  onToggleIngredient: (id: string) => void;
  onStartTimer: (label: string, seconds: number) => void;
  onClose: () => void;
}

export const CookModeModal: React.FC<CookModeModalProps> = ({
  recipe,
  scale,
  unitMode,
  tempUnit,
  checkedIngredients,
  onToggleIngredient,
  onStartTimer,
  onClose,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [showInlineQty, setShowInlineQty] = useState(true);

  const steps = recipe.steps;
  const currentStep = steps[stepIdx];

  // Screen Wake Lock while Cook Mode is open
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    if ('wakeLock' in navigator) {
      (navigator as unknown as { wakeLock: { request: (type: string) => Promise<{ release: () => Promise<void> }> } })
        .wakeLock.request('screen')
        .then((lock) => {
          wakeLock = lock;
        })
        .catch(() => {});
    }
    return () => {
      wakeLock?.release().catch(() => {});
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setStepIdx((i) => Math.min(steps.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setStepIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [steps.length, onClose]);

  if (!currentStep) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1E1915] text-[#FAF7F2]">
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wider text-[#C85A32] uppercase">Cook Mode · Wake Lock Active</p>
          <h2 className="truncate font-serif text-lg font-semibold">{recipe.title}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowInlineQty((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition sm:text-sm ${
              showInlineQty ? 'bg-[#C85A32]/25 text-[#F4A688]' : 'bg-white/10 text-white/70 hover:bg-white/20'
            }`}
            title="Show ingredient quantities inline in step text"
          >
            <Scale className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Inline Qty</span>
          </button>
          <button
            type="button"
            onClick={() => setShowIngredients((s) => !s)}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              showIngredients ? 'bg-[#C85A32] text-white' : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span className="hidden sm:inline">Ingredients</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
            title="Exit Cook Mode"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 sm:px-16">
          <div className="w-full max-w-3xl">
            <div className="mb-4 flex items-center gap-3">
              <span className="rounded-full bg-[#C85A32] px-3.5 py-1 text-sm font-semibold text-white">
                Step {stepIdx + 1} of {steps.length}
              </span>
              {currentStep.group && (
                <span className="text-sm font-medium text-[#D8CEC0]">{currentStep.group}</span>
              )}
            </div>

            <p className="font-serif text-2xl leading-relaxed font-normal text-white sm:text-4xl sm:leading-snug">
              {(() => {
                const text = convertTemperaturesInText(currentStep.text, tempUnit);
                if (!showInlineQty) return text;
                const segments = annotateStepWithIngredients(text, recipe.ingredients, scale, unitMode);
                return segments.map((seg, i) =>
                  seg.qty ? (
                    <span key={i}>
                      {seg.text}{' '}
                      <span className="inline-block rounded-lg bg-[#C85A32]/30 px-2 py-0.5 align-baseline font-sans text-base font-semibold text-[#F6B398] sm:text-xl">
                        {seg.qty}
                      </span>
                    </span>
                  ) : (
                    <React.Fragment key={i}>{seg.text}</React.Fragment>
                  )
                );
              })()}
            </p>

            {currentStep.tip && (
              <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-[#F0DFB8]/30 bg-[#F0DFB8]/10 px-4 py-3 text-sm leading-relaxed text-[#F5DFA8] sm:text-base">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#F5C563]" />
                <span>{convertTemperaturesInText(currentStep.tip, tempUnit)}</span>
              </div>
            )}

            {currentStep.timers && currentStep.timers.length > 0 && (
              <div className="mt-8 flex flex-wrap gap-3">
                {currentStep.timers.map((t, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onStartTimer(t.label, t.seconds)}
                    className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#C85A32] hover:border-[#C85A32]"
                  >
                    <Timer className="h-4 w-4" />
                    <span>Start {t.label} timer</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Slide-over Ingredients Drawer */}
        {showIngredients && (
          <aside className="w-full max-w-sm overflow-y-auto border-l border-white/10 bg-[#27211C] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold">Ingredients</h3>
              <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs">
                <Scale className="h-3 w-3" />
                {unitMode === 'metric' ? 'Grams' : 'Original'} · {Number(scale.toFixed(2))}×
              </span>
            </div>
            <ul className="space-y-2.5">
              {recipe.ingredients.map((ing) => {
                const display = formatIngredientMeasurement(ing, scale, unitMode);
                const checked = checkedIngredients.has(ing.id);
                return (
                  <li key={ing.id}>
                    <button
                      type="button"
                      onClick={() => onToggleIngredient(ing.id)}
                      className={`flex w-full items-baseline gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${
                        checked ? 'bg-white/5 text-white/40 line-through' : 'bg-white/10 text-white hover:bg-white/15'
                      }`}
                    >
                      <span className="font-semibold text-[#E88D67]">
                        {display.isEstimated ? '~' : ''}
                        {display.quantityText} {display.unitText}
                      </span>
                      <span>
                        {ing.item}
                        {ing.notes ? `, ${ing.notes}` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      {/* Bottom Progress & Controls */}
      <div className="border-t border-white/10 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20 disabled:opacity-30"
          >
            <ChevronLeft className="h-5 w-5" />
            <span>Previous</span>
          </button>

          <div className="hidden flex-1 gap-1.5 sm:flex">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`h-2 flex-1 rounded-full transition ${
                  idx === stepIdx ? 'bg-[#C85A32]' : idx < stepIdx ? 'bg-[#4A7C59]' : 'bg-white/15'
                }`}
                aria-label={`Go to step ${idx + 1}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => (stepIdx === steps.length - 1 ? onClose() : setStepIdx((i) => i + 1))}
            className="flex items-center gap-2 rounded-xl bg-[#C85A32] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#B24D28]"
          >
            <span>{stepIdx === steps.length - 1 ? 'Finish Cooking' : 'Next Step'}</span>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
