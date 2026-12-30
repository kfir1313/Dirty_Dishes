import { Recipe, TempUnit, UnitMode } from '../types/recipe';
import { convertTemperaturesInText, formatIngredientMeasurement } from './units';

export function formatRecipeAsMarkdown(
  recipe: Recipe,
  scale: number,
  unitMode: UnitMode,
  tempUnit: TempUnit
): string {
  const scaledServings = Math.max(1, Math.round(recipe.servings * scale * 10) / 10);
  const lines: string[] = [`# ${recipe.title}`, ''];

  if (recipe.description) {
    lines.push(recipe.description, '');
  }

  const meta: string[] = [`**Servings:** ${scaledServings} ${recipe.servingsLabel || 'servings'}`];
  if (recipe.prepTime) meta.push(`**Prep:** ${recipe.prepTime}`);
  if (recipe.cookTime) meta.push(`**Cook:** ${recipe.cookTime}`);
  if (recipe.totalTime) meta.push(`**Total:** ${recipe.totalTime}`);
  if (unitMode === 'metric') meta.push(`**Units:** Grams / kg`);
  lines.push(meta.join(' · '));
  if (recipe.tags && recipe.tags.length > 0) {
    lines.push(`**Tags:** ${recipe.tags.join(', ')}`);
  }
  lines.push('');

  lines.push('## Ingredients', '');
  for (const ing of recipe.ingredients) {
    const d = formatIngredientMeasurement(ing, scale, unitMode);
    const qty = d.quantityText ? `${d.isEstimated ? '~' : ''}${d.quantityText} ` : '';
    const unit = d.unitText ? `${d.unitText} ` : '';
    const notes = ing.notes ? `, ${ing.notes}` : '';
    lines.push(`- ${qty}${unit}${ing.item}${notes}`);
  }

  lines.push('', '## Method', '');
  recipe.steps.forEach((step, idx) => {
    lines.push(`${idx + 1}. ${convertTemperaturesInText(step.text, tempUnit)}`);
  });

  if (recipe.sourceUrl) {
    lines.push('', `Source: ${recipe.sourceUrl}`);
  }

  return lines.join('\n');
}

export function formatRecipeAsJson(
  recipe: Recipe,
  scale: number,
  unitMode: UnitMode,
  tempUnit: TempUnit
): string {
  const scaledServings = Math.max(1, Math.round(recipe.servings * scale * 10) / 10);
  const payload = {
    title: recipe.title,
    description: recipe.description,
    servings: scaledServings,
    servingsLabel: recipe.servingsLabel || 'servings',
    scale,
    unitMode,
    prepTime: recipe.prepTime,
    cookTime: recipe.cookTime,
    totalTime: recipe.totalTime,
    sourceType: recipe.sourceType,
    sourceUrl: recipe.sourceUrl,
    tags: recipe.tags || [],
    ingredients: recipe.ingredients.map((ing) => {
      const d = formatIngredientMeasurement(ing, scale, unitMode);
      return {
        quantity: d.quantityText || null,
        unit: d.unitText || null,
        isEstimated: d.isEstimated,
        item: ing.item,
        notes: ing.notes || null,
        raw: ing.raw,
      };
    }),
    steps: recipe.steps.map((s, idx) => ({
      step: idx + 1,
      text: convertTemperaturesInText(s.text, tempUnit),
      timers: s.timers || [],
    })),
  };

  return JSON.stringify(payload, null, 2);
}
