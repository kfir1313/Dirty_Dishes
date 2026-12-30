import { useEffect, useState } from 'react';
import { BookOpen, Plus, Settings, UtensilsCrossed } from 'lucide-react';
import { MealGroup, Recipe } from './types/recipe';
import { SAMPLE_RECIPE } from './utils/parser';
import { ImportView } from './components/ImportView';
import { RecipeView } from './components/RecipeView';
import { RecipesLibraryView } from './components/RecipesLibraryView';
import { ActiveTimer, TimerBar } from './components/TimerBar';
import { SettingsModal } from './components/SettingsModal';

const STORAGE_RECIPES_KEY = 'mise_saved_recipes_v1';
const STORAGE_MEAL_GROUPS_KEY = 'dirty_dishes_meal_groups_v1';
const STORAGE_GEMINI_KEY = 'mise_gemini_api_key_v1';

export function App() {
  const [recipes, setRecipes] = useState<Recipe[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_RECIPES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Recipe[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [SAMPLE_RECIPE];
  });

  const [mealGroups, setMealGroups] = useState<MealGroup[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_MEAL_GROUPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MealGroup[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [selectedId, setSelectedId] = useState<string>(() => recipes[0]?.id || SAMPLE_RECIPE.id);
  const [mode, setMode] = useState<'view' | 'import' | 'library'>('view');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [geminiKey, setGeminiKey] = useState<string>(() => localStorage.getItem(STORAGE_GEMINI_KEY) || '');
  const [timers, setTimers] = useState<ActiveTimer[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RECIPES_KEY, JSON.stringify(recipes));
    } catch {
      // ignore quota errors
    }
  }, [recipes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MEAL_GROUPS_KEY, JSON.stringify(mealGroups));
    } catch {
      // ignore quota errors
    }
  }, [mealGroups]);

  // Load & sync recipes and meal groups with backend SQLite DB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [recRes, grpRes] = await Promise.all([
          fetch('/api/recipes'),
          fetch('/api/meal-groups'),
        ]);
        if (!recRes.ok || !grpRes.ok) return;
        const recData = (await recRes.json()) as { recipes?: Recipe[] };
        const grpData = (await grpRes.json()) as { mealGroups?: MealGroup[] };

        let serverRecipes = recData.recipes || [];
        let serverGroups = grpData.mealGroups || [];

        // If server DB is empty, migrate any localStorage recipes/groups or seed SAMPLE_RECIPE
        if (serverRecipes.length === 0) {
          const syncRes = await fetch('/api/sync/import-local', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipes: recipes.length > 0 ? recipes : [SAMPLE_RECIPE],
              mealGroups,
            }),
          });
          if (syncRes.ok) {
            const synced = (await syncRes.json()) as {
              recipes?: Recipe[];
              mealGroups?: MealGroup[];
            };
            serverRecipes = synced.recipes || serverRecipes;
            serverGroups = synced.mealGroups || serverGroups;
          }
        }

        if (!cancelled && serverRecipes.length > 0) {
          setRecipes(serverRecipes);
          setSelectedId((prev) =>
            serverRecipes.some((r) => r.id === prev) ? prev : serverRecipes[0].id
          );
          setMealGroups(serverGroups);
        }
      } catch {
        // Offline or server unavailable; localStorage cache remains active
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (timers.every((t) => !t.running)) return;
    const interval = setInterval(() => {
      setTimers((prev) =>
        prev.map((t) => {
          if (!t.running) return t;
          if (t.remaining <= 1) {
            return { ...t, remaining: 0, running: false };
          }
          return { ...t, remaining: t.remaining - 1 };
        })
      );
    }, 1000);
    return () => clearInterval(interval);
  }, [timers]);

  const activeRecipe = recipes.find((r) => r.id === selectedId) || recipes[0];

  const handleRecipeCreated = (newRecipe: Recipe) => {
    setRecipes((prev) => [newRecipe, ...prev]);
    setSelectedId(newRecipe.id);
    setMode('view');
    fetch('/api/recipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRecipe),
    }).catch(() => {});
  };

  const handleUpdateRecipe = (updated: Recipe) => {
    setRecipes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    fetch(`/api/recipes/${encodeURIComponent(updated.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    }).catch(() => {});
  };

  const handleDeleteRecipe = (id: string) => {
    setRecipes((prev) => {
      const filtered = prev.filter((r) => r.id !== id);
      const nextList = filtered.length > 0 ? filtered : [SAMPLE_RECIPE];
      if (selectedId === id) {
        setSelectedId(nextList[0].id);
      }
      return nextList;
    });
    fetch(`/api/recipes/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});

    setMealGroups((prev) =>
      prev.map((g) => {
        if (!g.recipeIds.includes(id)) return g;
        const updated = { ...g, recipeIds: g.recipeIds.filter((rid) => rid !== id) };
        fetch(`/api/meal-groups/${encodeURIComponent(g.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        }).catch(() => {});
        return updated;
      })
    );
  };

  const handleCreateMealGroup = (name: string, notes?: string, initialRecipeIds: string[] = []) => {
    const newGroup: MealGroup = {
      id: crypto.randomUUID(),
      name,
      notes,
      recipeIds: initialRecipeIds,
      createdAt: new Date().toISOString(),
    };
    setMealGroups((prev) => [newGroup, ...prev]);
    fetch('/api/meal-groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newGroup),
    }).catch(() => {});
  };

  const handleDeleteMealGroup = (groupId: string) => {
    setMealGroups((prev) => prev.filter((g) => g.id !== groupId));
    fetch(`/api/meal-groups/${encodeURIComponent(groupId)}`, { method: 'DELETE' }).catch(() => {});
  };

  const handleToggleRecipeInGroup = (groupId: string, recipeId: string) => {
    setMealGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const exists = g.recipeIds.includes(recipeId);
        const updated: MealGroup = {
          ...g,
          recipeIds: exists
            ? g.recipeIds.filter((id) => id !== recipeId)
            : [...g.recipeIds, recipeId],
        };
        fetch(`/api/meal-groups/${encodeURIComponent(groupId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        }).catch(() => {});
        return updated;
      })
    );
  };

  const handleImportBackup = async (data: {
    recipes: Recipe[];
    mealGroups: MealGroup[];
  }): Promise<number> => {
    const existingIds = new Set(recipes.map((r) => r.id));
    const newRecipes = data.recipes.filter((r) => r && r.id && !existingIds.has(r.id));

    setRecipes((prev) => [...newRecipes, ...prev]);
    setMealGroups((prev) => {
      const existingGrpIds = new Set(prev.map((g) => g.id));
      const newGroups = data.mealGroups.filter((g) => g && g.id && !existingGrpIds.has(g.id));
      return [...newGroups, ...prev];
    });

    try {
      const res = await fetch('/api/sync/import-local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        const synced = (await res.json()) as {
          recipes?: Recipe[];
          mealGroups?: MealGroup[];
        };
        if (synced.recipes?.length) setRecipes(synced.recipes);
        if (synced.mealGroups) setMealGroups(synced.mealGroups);
      }
    } catch {
      // localStorage already updated
    }

    return newRecipes.length;
  };

  const handleStartTimer = (label: string, seconds: number) => {
    setTimers((prev) => [
      ...prev,
      { id: crypto.randomUUID(), label, remaining: seconds, running: true },
    ]);
  };

  const handleSaveGeminiKey = (key: string) => {
    setGeminiKey(key);
    if (key) localStorage.setItem(STORAGE_GEMINI_KEY, key);
    else localStorage.removeItem(STORAGE_GEMINI_KEY);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-20 text-[#1E1915]">
      {/* Header */}
      <header className="no-print border-b border-[#E8E0D5] bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => setMode('view')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C85A32] text-white shadow-xs">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <span className="font-serif text-xl font-bold tracking-tight text-[#1E1915]">Dirty Dishes</span>
              <span className="hidden text-xs text-[#6B5E53] sm:block">Easy-to-Follow Recipe Studio</span>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('library')}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                mode === 'library'
                  ? 'border-[#C85A32] bg-[#C85A32]/10 text-[#C85A32]'
                  : 'border-[#E8E0D5] bg-white text-[#1E1915] hover:bg-[#FAF7F2]'
              }`}
            >
              <BookOpen className="h-4 w-4 text-[#C85A32]" />
              <span className="hidden sm:inline">My Recipes</span>
              <span className="rounded-full bg-[#FAF7F2] px-1.5 py-0.5 text-xs text-[#6B5E53]">
                {recipes.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode('import')}
              className="flex items-center gap-1.5 rounded-xl bg-[#C85A32] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#B24D28] sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Import Recipe</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-xl border border-[#E8E0D5] bg-white p-2 text-[#6B5E53] transition hover:bg-[#FAF7F2] hover:text-[#1E1915]"
              title="Settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="px-4 pt-6 sm:px-6 sm:pt-8">
        {mode === 'import' ? (
          <ImportView
            geminiKey={geminiKey}
            onRecipeCreated={handleRecipeCreated}
            onCancel={() => setMode('view')}
          />
        ) : mode === 'library' ? (
          <RecipesLibraryView
            recipes={recipes}
            mealGroups={mealGroups}
            onSelectRecipe={(id) => {
              setSelectedId(id);
              setMode('view');
            }}
            onDeleteRecipe={handleDeleteRecipe}
            onImportNew={() => setMode('import')}
            onImportBackup={handleImportBackup}
            onCreateMealGroup={handleCreateMealGroup}
            onDeleteMealGroup={handleDeleteMealGroup}
            onToggleRecipeInGroup={handleToggleRecipeInGroup}
          />
        ) : (
          activeRecipe && (
            <RecipeView
              key={activeRecipe.id}
              recipe={activeRecipe}
              geminiKey={geminiKey}
              mealGroups={mealGroups}
              onToggleRecipeInGroup={handleToggleRecipeInGroup}
              onCreateMealGroup={handleCreateMealGroup}
              onUpdateRecipe={handleUpdateRecipe}
              onStartTimer={handleStartTimer}
            />
          )
        )}
      </main>

      <TimerBar
        timers={timers}
        onToggle={(id) =>
          setTimers((prev) => prev.map((t) => (t.id === id ? { ...t, running: !t.running } : t)))
        }
        onAddMinute={(id) =>
          setTimers((prev) =>
            prev.map((t) => (t.id === id ? { ...t, remaining: t.remaining + 60, running: true } : t))
          )
        }
        onRemove={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
      />

      {settingsOpen && (
        <SettingsModal
          geminiKey={geminiKey}
          onSaveKey={handleSaveGeminiKey}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
