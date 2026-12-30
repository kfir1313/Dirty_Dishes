import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarHeart,
  Check,
  Clock,
  Download,
  Layers,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { MealGroup, Recipe } from '../types/recipe';

interface RecipesLibraryViewProps {
  recipes: Recipe[];
  mealGroups: MealGroup[];
  onSelectRecipe: (id: string) => void;
  onDeleteRecipe: (id: string) => void;
  onImportNew: () => void;
  onImportBackup: (data: { recipes: Recipe[]; mealGroups: MealGroup[] }) => Promise<number>;
  onCreateMealGroup: (name: string, notes?: string) => void;
  onDeleteMealGroup: (groupId: string) => void;
  onToggleRecipeInGroup: (groupId: string, recipeId: string) => void;
}

type SubTab = 'all' | 'meals';

export const RecipesLibraryView: React.FC<RecipesLibraryViewProps> = ({
  recipes,
  mealGroups,
  onSelectRecipe,
  onDeleteRecipe,
  onImportNew,
  onImportBackup,
  onCreateMealGroup,
  onDeleteMealGroup,
  onToggleRecipeInGroup,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('all');
  const [search, setSearch] = useState('');
  const [groupByTags, setGroupByTags] = useState(false);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);

  // Meal group creation state
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupNotes, setNewGroupNotes] = useState('');
  const [pickerOpenGroupId, setPickerOpenGroupId] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerTag, setPickerTag] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const handleExportBackup = () => {
    const payload = JSON.stringify({ recipes, mealGroups }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dirty-dishes-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupStatus('Backup downloaded!');
    setTimeout(() => setBackupStatus(null), 2500);
  };

  const handleBackupFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { recipes?: Recipe[]; mealGroups?: MealGroup[] };
      const count = await onImportBackup({
        recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
        mealGroups: Array.isArray(parsed.mealGroups) ? parsed.mealGroups : [],
      });
      setBackupStatus(`Imported ${count} recipe${count === 1 ? '' : 's'}!`);
      setTimeout(() => setBackupStatus(null), 3000);
    } catch {
      setBackupStatus('Invalid backup file.');
      setTimeout(() => setBackupStatus(null), 3000);
    }
    if (backupInputRef.current) backupInputRef.current.value = '';
  };

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      for (const t of r.tags || []) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      if (selectedTagFilter && !(r.tags || []).includes(selectedTagFilter)) {
        return false;
      }
      if (!q) return true;
      const inTitle = r.title.toLowerCase().includes(q);
      const inDesc = (r.description || '').toLowerCase().includes(q);
      const inTags = (r.tags || []).some((t) => t.toLowerCase().includes(q));
      return inTitle || inDesc || inTags;
    });
  }, [recipes, search, selectedTagFilter]);

  const groupedByTag = useMemo(() => {
    const map = new Map<string, Recipe[]>();
    for (const r of filteredRecipes) {
      const rTags = r.tags && r.tags.length > 0 ? r.tags : ['Untagged'];
      for (const tag of rTags) {
        const list = map.get(tag) || [];
        list.push(r);
        map.set(tag, list);
      }
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'Untagged') return 1;
      if (b === 'Untagged') return -1;
      return a.localeCompare(b);
    });
  }, [filteredRecipes]);

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    onCreateMealGroup(newGroupName.trim(), newGroupNotes.trim() || undefined);
    setNewGroupName('');
    setNewGroupNotes('');
  };

  const renderRecipeCard = (r: Recipe) => (
    <div
      key={r.id}
      onClick={() => onSelectRecipe(r.id)}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[#E8E0D5] bg-white shadow-2xs transition hover:-translate-y-0.5 hover:border-[#C85A32]/50 hover:shadow-md"
    >
      {r.imageUrl && (
        <div className="h-36 w-full overflow-hidden bg-[#FAF7F2]">
          <img
            src={r.imageUrl}
            alt={r.title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex items-start justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold leading-snug text-[#1E1915] group-hover:text-[#C85A32]">
            {r.title}
          </h3>
          {recipes.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteRecipe(r.id);
              }}
              className="shrink-0 rounded-lg p-1.5 text-[#9C8E82] opacity-70 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
              title="Delete recipe"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {r.description && (
          <p className="mb-3 line-clamp-2 text-xs leading-relaxed text-[#6B5E53]">{r.description}</p>
        )}

        <div className="mt-auto space-y-2.5 pt-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#4A4038]">
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2 py-1">
              <Users className="h-3 w-3 text-[#C85A32]" />
              {r.servings} {r.servingsLabel || 'servings'}
            </span>
            {(r.totalTime || r.prepTime) && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2 py-1">
                <Clock className="h-3 w-3 text-[#C85A32]" />
                {r.totalTime || r.prepTime}
              </span>
            )}
            <span className="text-[11px] text-[#9C8E82]">
              {r.ingredients.length} ing · {r.steps.length} steps
            </span>
          </div>

          {r.tags && r.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {r.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#E8E0D5]/80 bg-[#FAF7F2] px-2 py-0.5 text-[11px] font-medium text-[#6B5E53]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Page Header & Sub-Page Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E8E0D5] bg-white p-5 shadow-xs sm:px-7">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-[#1E1915] sm:text-3xl">
            Recipe Box
          </h1>
          <p className="mt-0.5 text-sm text-[#6B5E53]">
            Browse all saved recipes by tag or organize upcoming meals in one place.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E0D5] bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#4A4038] hover:bg-[#EFE8DD]"
              title="Download all recipes & meal groups as a backup file"
            >
              <Download className="h-3.5 w-3.5 text-[#C85A32]" />
              <span>Export Backup</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleBackupFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E0D5] bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#4A4038] hover:bg-[#EFE8DD]"
              title="Import recipes & meal groups from a backup file"
            >
              <Upload className="h-3.5 w-3.5 text-[#C85A32]" />
              <span>Import Backup</span>
            </button>
            {backupStatus && (
              <span className="text-xs font-semibold text-[#4A7C59]">{backupStatus}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-2xl bg-[#FAF7F2] p-1">
          <button
            type="button"
            onClick={() => setSubTab('all')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              subTab === 'all'
                ? 'bg-white text-[#1E1915] shadow-xs'
                : 'text-[#6B5E53] hover:text-[#1E1915]'
            }`}
          >
            <BookOpen className="h-4 w-4 text-[#C85A32]" />
            <span>All Recipes</span>
            <span className="rounded-full bg-[#FAF7F2] px-1.5 py-0.5 text-[11px] text-[#6B5E53]">
              {recipes.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('meals')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              subTab === 'meals'
                ? 'bg-white text-[#1E1915] shadow-xs'
                : 'text-[#6B5E53] hover:text-[#1E1915]'
            }`}
          >
            <CalendarHeart className="h-4 w-4 text-[#C85A32]" />
            <span>Meal Groups</span>
            <span className="rounded-full bg-[#FAF7F2] px-1.5 py-0.5 text-[11px] text-[#6B5E53]">
              {mealGroups.length}
            </span>
          </button>
        </div>
      </div>

      {/* SUB-PAGE 1: ALL RECIPES */}
      {subTab === 'all' && (
        <div className="space-y-5">
          {/* Search + Group by Tags Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9C8E82]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search recipes, ingredients, or tags..."
                className="w-full rounded-2xl border border-[#E8E0D5] bg-white py-2.5 pr-4 pl-10 text-sm text-[#1E1915] placeholder-[#9C8E82] focus:border-[#C85A32] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setGroupByTags((v) => !v);
                setSelectedTagFilter(null);
              }}
              className={`flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-semibold transition sm:text-sm ${
                groupByTags
                  ? 'border-[#C85A32] bg-[#C85A32] text-white shadow-xs'
                  : 'border-[#E8E0D5] bg-white text-[#4A4038] hover:bg-[#FAF7F2]'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>Group by Tags</span>
            </button>

            <button
              type="button"
              onClick={onImportNew}
              className="flex items-center gap-1.5 rounded-2xl bg-[#1E1915] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#352D27] sm:text-sm"
            >
              <Plus className="h-4 w-4 text-[#E88D67]" />
              <span>New Recipe</span>
            </button>
          </div>

          {/* Tag Filter Pills (when not grouped by tags) */}
          {!groupByTags && allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedTagFilter(null)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selectedTagFilter === null
                    ? 'bg-[#1E1915] text-white'
                    : 'border border-[#E8E0D5] bg-white text-[#6B5E53] hover:text-[#1E1915]'
                }`}
              >
                All
              </button>
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTagFilter(selectedTagFilter === tag ? null : tag)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedTagFilter === tag
                      ? 'bg-[#C85A32] text-white'
                      : 'border border-[#E8E0D5] bg-white text-[#6B5E53] hover:border-[#C85A32]/50 hover:text-[#1E1915]'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {/* Recipes Grid or Grouped Sections */}
          {filteredRecipes.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D8CEC0] bg-white/60 p-12 text-center">
              <p className="font-serif text-lg text-[#1E1915]">No matching recipes</p>
              <p className="mt-1 text-sm text-[#6B5E53]">Try clearing your search or tag filter.</p>
            </div>
          ) : groupByTags ? (
            <div className="space-y-8">
              {groupedByTag.map(([tag, tagRecipes]) => (
                <section key={tag} className="space-y-3">
                  <div className="flex items-center gap-2 border-b border-[#E8E0D5] pb-2">
                    <Tag className="h-4 w-4 text-[#C85A32]" />
                    <h2 className="font-serif text-xl font-semibold text-[#1E1915]">{tag}</h2>
                    <span className="rounded-full bg-[#EFE8DD] px-2 py-0.5 text-xs font-semibold text-[#6B5E53]">
                      {tagRecipes.length}
                    </span>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {tagRecipes.map((r) => renderRecipeCard(r))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRecipes.map((r) => renderRecipeCard(r))}
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE 2: MEAL GROUPS */}
      {subTab === 'meals' && (
        <div className="space-y-6">
          {/* Create New Meal Group */}
          <form
            onSubmit={handleCreateGroup}
            className="flex flex-wrap items-end gap-3 rounded-3xl border border-[#E8E0D5] bg-white p-5 shadow-xs"
          >
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                New Meal Group Name
              </label>
              <input
                type="text"
                required
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Friday Night Dinner, Sunday Brunch..."
                className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="min-w-[180px] flex-1">
              <label className="mb-1 block text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                Notes / Date (optional)
              </label>
              <input
                type="text"
                value={newGroupNotes}
                onChange={(e) => setNewGroupNotes(e.target.value)}
                placeholder="e.g. 6 guests · Make sauce ahead"
                className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-[#C85A32] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B24D28]"
            >
              <Plus className="h-4 w-4" />
              <span>Create Group</span>
            </button>
          </form>

          {/* Meal Groups List */}
          {mealGroups.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D8CEC0] bg-white/60 p-12 text-center">
              <CalendarHeart className="mx-auto mb-3 h-8 w-8 text-[#C85A32]" />
              <p className="font-serif text-lg font-semibold text-[#1E1915]">No meal groups yet</p>
              <p className="mt-1 text-sm text-[#6B5E53]">
                Create a meal group above to organize multiple recipes for a dinner party, weeknight prep, or holiday.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {mealGroups.map((group) => {
                const groupRecipes = group.recipeIds
                  .map((id) => recipes.find((r) => r.id === id))
                  .filter((r): r is Recipe => Boolean(r));
                const isPickerOpen = pickerOpenGroupId === group.id;

                return (
                  <section
                    key={group.id}
                    className="rounded-3xl border border-[#E8E0D5] bg-white p-6 shadow-xs"
                  >
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h2 className="font-serif text-xl font-semibold text-[#1E1915]">{group.name}</h2>
                          <span className="rounded-full bg-[#FAF7F2] px-2.5 py-0.5 text-xs font-semibold text-[#C85A32]">
                            {groupRecipes.length} {groupRecipes.length === 1 ? 'recipe' : 'recipes'}
                          </span>
                        </div>
                        {group.notes && <p className="mt-1 text-sm text-[#6B5E53]">{group.notes}</p>}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPickerOpenGroupId(isPickerOpen ? null : group.id);
                            setPickerSearch('');
                            setPickerTag(null);
                          }}
                          className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                            isPickerOpen
                              ? 'bg-[#1E1915] text-white'
                              : 'bg-[#C85A32]/10 text-[#C85A32] hover:bg-[#C85A32]/20'
                          }`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{isPickerOpen ? 'Done Adding' : 'Add / Remove Recipes'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMealGroup(group.id)}
                          className="rounded-xl p-1.5 text-[#9C8E82] hover:bg-red-50 hover:text-red-600"
                          title="Delete meal group"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Recipe Picker with Search & Tag Filter */}
                    {isPickerOpen && (
                      <div className="mb-5 space-y-3 rounded-2xl border border-[#E8E0D5] bg-[#FAF7F2]/70 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
                            Select recipes for "{group.name}"
                          </p>
                          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9C8E82]" />
                            <input
                              type="text"
                              value={pickerSearch}
                              onChange={(e) => setPickerSearch(e.target.value)}
                              placeholder="Search recipes by name..."
                              className="w-full rounded-xl border border-[#E8E0D5] bg-white py-1.5 pr-3 pl-8 text-xs text-[#1E1915] placeholder-[#9C8E82] focus:border-[#C85A32] focus:outline-none"
                            />
                          </div>
                        </div>

                        {allTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPickerTag(null)}
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                                pickerTag === null
                                  ? 'bg-[#1E1915] text-white'
                                  : 'border border-[#E8E0D5] bg-white text-[#6B5E53] hover:text-[#1E1915]'
                              }`}
                            >
                              All
                            </button>
                            {allTags.map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => setPickerTag(pickerTag === tag ? null : tag)}
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                                  pickerTag === tag
                                    ? 'bg-[#C85A32] text-white'
                                    : 'border border-[#E8E0D5] bg-white text-[#6B5E53] hover:border-[#C85A32]/50'
                                }`}
                              >
                                {tag}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {(() => {
                            const pq = pickerSearch.trim().toLowerCase();
                            const pickerMatches = recipes.filter((r) => {
                              if (pickerTag && !(r.tags || []).includes(pickerTag)) return false;
                              if (pq && !r.title.toLowerCase().includes(pq)) return false;
                              return true;
                            });
                            if (pickerMatches.length === 0) {
                              return (
                                <p className="text-xs text-[#6B5E53]">No recipes match your filter.</p>
                              );
                            }
                            return pickerMatches.map((r) => {
                              const included = group.recipeIds.includes(r.id);
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => onToggleRecipeInGroup(group.id, r.id)}
                                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                                    included
                                      ? 'border-[#4A7C59] bg-[#4A7C59] text-white'
                                      : 'border-[#E8E0D5] bg-white text-[#1E1915] hover:border-[#C85A32]'
                                  }`}
                                >
                                  {included ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                  <span>{r.title}</span>
                                </button>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Group's Recipes */}
                    {groupRecipes.length === 0 ? (
                      <p className="rounded-2xl bg-[#FAF7F2]/60 px-4 py-6 text-center text-sm text-[#6B5E53]">
                        No recipes in this group yet. Click <strong>Add / Remove Recipes</strong> above to add some!
                      </p>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {groupRecipes.map((r) => (
                          <div
                            key={r.id}
                            onClick={() => onSelectRecipe(r.id)}
                            className="group flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-[#E8E0D5] bg-[#FAF7F2]/50 p-4 transition hover:border-[#C85A32]/60 hover:bg-white"
                          >
                            <div className="min-w-0">
                              <h3 className="truncate font-serif text-base font-semibold text-[#1E1915] group-hover:text-[#C85A32]">
                                {r.title}
                              </h3>
                              <p className="mt-1 text-xs text-[#6B5E53]">
                                {r.servings} {r.servingsLabel || 'servings'}
                                {r.totalTime || r.prepTime ? ` · ${r.totalTime || r.prepTime}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleRecipeInGroup(group.id, r.id);
                              }}
                              className="shrink-0 rounded-lg p-1 text-[#9C8E82] hover:bg-black/5 hover:text-[#1E1915]"
                              title="Remove from meal group"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
