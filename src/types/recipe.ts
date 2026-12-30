export interface Ingredient {
  id: string;
  raw: string;
  quantity: number | null;
  quantityMax?: number | null;
  unit: string;
  item: string;
  notes?: string;
  group?: string;
}

export interface StepTimer {
  label: string;
  seconds: number;
}

export interface RecipeStep {
  id: string;
  text: string;
  tip?: string;
  group?: string;
  timers?: StepTimer[];
}

export interface Recipe {
  id: string;
  title: string;
  description?: string;
  servings: number;
  servingsLabel?: string;
  prepTime?: string;
  cookTime?: string;
  totalTime?: string;
  sourceType: 'url' | 'text' | 'image' | 'sample';
  sourceUrl?: string;
  imageUrl?: string;
  ingredients: Ingredient[];
  steps: RecipeStep[];
  tags?: string[];
  createdAt: string;
}

export type UnitMode = 'original' | 'metric';
export type TempUnit = 'original' | 'F' | 'C';

export interface MealGroup {
  id: string;
  name: string;
  notes?: string;
  recipeIds: string[];
  createdAt: string;
}
