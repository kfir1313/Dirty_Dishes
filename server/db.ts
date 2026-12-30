import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { MealGroup, Recipe } from '../src/types/recipe';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'dirty-dishes.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meal_groups (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export function listRecipes(): Recipe[] {
  const rows = db
    .prepare('SELECT data FROM recipes ORDER BY created_at DESC')
    .all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as Recipe);
}

export function upsertRecipe(recipe: Recipe): Recipe {
  const now = new Date().toISOString();
  const createdAt = recipe.createdAt || now;
  db.prepare(
    `INSERT INTO recipes (id, data, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
  ).run(recipe.id, JSON.stringify(recipe), createdAt, now);
  return recipe;
}

export function deleteRecipe(id: string): void {
  db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
}

export function listMealGroups(): MealGroup[] {
  const rows = db
    .prepare('SELECT data FROM meal_groups ORDER BY created_at DESC')
    .all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as MealGroup);
}

export function upsertMealGroup(group: MealGroup): MealGroup {
  const now = new Date().toISOString();
  const createdAt = group.createdAt || now;
  db.prepare(
    `INSERT INTO meal_groups (id, data, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
  ).run(group.id, JSON.stringify(group), createdAt, now);
  return group;
}

export function deleteMealGroup(id: string): void {
  db.prepare('DELETE FROM meal_groups WHERE id = ?').run(id);
}
