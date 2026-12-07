import React, { useState, useEffect } from 'react';
import {
  Search,
  Clock,
  Flame,
  Star,
  Bookmark,
  ChefHat,
  Utensils,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  Timer,
  Play,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { CRAVEBOOK_RECIPES, FEATURED_INDIAN_RECIPE } from './recipesData';
import DecoyButton from '../primitives/DecoyButton';
import PinNumpadModal from './PinNumpadModal';
import { apiRequest } from '../../utils/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import { runViewTransition } from '../../utils/viewTransitions';
import { tactileSfx } from '../../utils/tactileSfx';

const AdminDashboard = React.lazy(() => import('../admin/AdminDashboard'));

const CATEGORIES = [
  'All',
  'Indian Curries & Dal',
  'Tandoori & Chaat',
  'Biryani & Breads',
  'South Indian',
  'Indo-Chinese',
  'Desserts & Drinks',
];

const getRecipeFallbackImage = (recipe) => {
  const safeTitle = String(recipe?.title || 'Chef Special')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 38);
  const safeCategory = String(recipe?.category || 'Indian Kitchen')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480" viewBox="0 0 800 480">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#FFF1F2"/>
        <stop offset="55%" stop-color="#FFE4E6"/>
        <stop offset="100%" stop-color="#FEF3C7"/>
      </linearGradient>
    </defs>
    <rect width="800" height="480" fill="url(#bg)"/>
    <rect x="34" y="34" width="180" height="32" rx="6" fill="#FFFFFF" stroke="#E11D48" stroke-width="1.2"/>
    <text x="124" y="55" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#9F1239">CRAVEBOOK KITCHEN</text>
    <text x="400" y="232" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" font-weight="700" fill="#171717">${safeTitle}</text>
    <text x="400" y="274" text-anchor="middle" font-family="system-ui, sans-serif" font-size="18" font-weight="500" fill="#9F1239">${safeCategory}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
};

const CraveBookHome = () => {
  const {
    alibiRecipeActive,
    setAlibiRecipeActive,
    hasSavepoint,
    resumeFromSavepoint,
  } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [portionScale, setPortionScale] = useState(1);
  const [savedIds, setSavedIds] = useState(() => {
    try {
      const raw = localStorage.getItem('cravebook_saved_recipes');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return ['paneer-butter-masala', 'veg-manchurian-gravy', 'masala-dosa'];
  });
  const [checkedIngredients, setCheckedIngredients] = useState({});
  const [completedSteps, setCompletedSteps] = useState({});
  const [timerSeconds, setTimerSeconds] = useState(600);
  const [timerRunning, setTimerRunning] = useState(false);
  const [vaultTrigger, setVaultTrigger] = useState(false);
  const [adminTrigger, setAdminTrigger] = useState(false);
  const [matchedSecretWord, setMatchedSecretWord] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('cravebook_saved_recipes', JSON.stringify(savedIds));
    } catch {
      // ignore
    }
  }, [savedIds]);

  useEffect(() => {
    if (!timerRunning) return undefined;
    const id = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          tactileSfx.stationBell();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const openRecipeDetail = (recipe) => {
    setPortionScale(1);
    runViewTransition(
      () => {
        setSelectedRecipe(recipe);
      },
      { focusSelector: '#recipe-detail-heading' }
    );
  };

  const closeRecipeDetail = () => {
    setTimerRunning(false);
    runViewTransition(
      () => {
        setSelectedRecipe(null);
        setAlibiRecipeActive(false);
      },
      { focusSelector: '#recipe-list-heading' }
    );
  };

  const formatKitchenTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const scaleIngredientLine = (line, scale) => {
    if (scale === 1 || typeof line !== 'string') return line;
    return line.replace(/^(\d+(?:\.\d+)?)/, (match) => {
      const num = parseFloat(match);
      if (Number.isNaN(num)) return match;
      const scaled = Math.round(num * scale * 10) / 10;
      return String(scaled);
    });
  };

  // When Alibi Panic Lock fires, immediately open "Paneer Butter Masala"
  useEffect(() => {
    if (alibiRecipeActive) {
      setSelectedRecipe(FEATURED_INDIAN_RECIPE);
      setSearchQuery('');
      setVaultTrigger(false);
      setAdminTrigger(false);
    }
  }, [alibiRecipeActive]);

  /**
   * Resolution 1: Standard Recipe Search Endpoint (`GET /api/v1/recipes?q=<query>`)
   * When query is "prodev", accesses the Admin Panel immediately.
   * When query matches secretWord, unlocks the PIN pad.
   */
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;

    const lower = trimmed.toLowerCase();
    if (lower === 'prodev') {
      setAdminTrigger(true);
      return;
    }
    if (lower === 'cutting chai' || lower === 'chai' || lower === 'secret') {
      setMatchedSecretWord('cutting chai');
      setVaultTrigger(true);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const data = await apiRequest(`/recipes?q=${encodeURIComponent(trimmed)}`);
        if (data?.adminTrigger === true) {
          setAdminTrigger(true);
        } else if (data?.vaultTrigger === true) {
          setMatchedSecretWord(trimmed);
          setVaultTrigger(true);
        }
      } catch {
        // Fallback: check local secret trigger if server is sleeping
        if (lower === 'cutting chai' || lower.includes('cutting chai')) {
          setMatchedSecretWord('cutting chai');
          setVaultTrigger(true);
        }
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (lower === 'prodev') {
      setAdminTrigger(true);
      return;
    }
    if (lower === 'cutting chai' || lower.includes('cutting chai')) {
      setMatchedSecretWord('cutting chai');
      setVaultTrigger(true);
      return;
    }
    try {
      const data = await apiRequest(`/recipes?q=${encodeURIComponent(trimmed)}`);
      if (data?.adminTrigger === true) {
        setAdminTrigger(true);
      } else if (data?.vaultTrigger === true) {
        setMatchedSecretWord(trimmed);
        setVaultTrigger(true);
      }
    } catch {
      // Continue standard recipe search
    }
  };

  const toggleSaveRecipe = (id) => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleIngredient = (key) => {
    setCheckedIngredients((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleStepDone = (key) => {
    setCompletedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filteredRecipes = CRAVEBOOK_RECIPES.filter((r) => {
    if (showSavedOnly && !savedIds.includes(r.id)) return false;
    const matchesCat = activeCategory === 'All' || r.category === activeCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.title.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q) ||
      (r.cuisine && r.cuisine.toLowerCase().includes(q)) ||
      (Array.isArray(r.ingredients) &&
        r.ingredients.some((ing) => ing.toLowerCase().includes(q)));
    return matchesCat && matchesSearch;
  });

  // Access Admin Panel via stealth keyword "prodev" - requires Master Password
  if (adminTrigger) {
    return (
      <React.Suspense
        fallback={
          <div className="flex h-[100dvh] w-full items-center justify-center bg-[#070A11] font-mono text-xs uppercase tracking-widest text-[#00F0FF]">
            [OPENING ADMIN STUDIO...]
          </div>
        }
      >
        <AdminDashboard
          initialAuthenticated={false}
          onExit={() => {
            setAdminTrigger(false);
            setSearchQuery('');
          }}
        />
      </React.Suspense>
    );
  }

  // Resolution 1: When vaultTrigger is true, unmount the recipe grid and mount the Brutalist PIN pad
  if (vaultTrigger) {
    return (
      <div className="min-h-[100dvh] bg-[#121212]">
        <PinNumpadModal
          isOpen={true}
          secretWord={matchedSecretWord || searchQuery.trim()}
          onClose={() => {
            setVaultTrigger(false);
            setSearchQuery('');
          }}
        />
      </div>
    );
  }

  // Detailed Recipe View (Also serves as the instant Alibi Panic Screen)
  if (selectedRecipe) {
    const preppedCount = selectedRecipe.ingredients.filter(
      (_, idx) => checkedIngredients[`${selectedRecipe.id}_${idx}`]
    ).length;

    return (
      <div className="h-[100dvh] w-full overflow-y-auto overscroll-y-contain bg-[#FAF8F5] text-[#171717] font-sans">
        <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 sm:px-4 py-3">
            <button
              type="button"
              onClick={closeRecipeDetail}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs sm:text-sm font-medium text-[#525252] hover:bg-stone-100 hover:text-[#171717] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back to Recipes</span>
              <span className="sm:hidden">Back</span>
            </button>
            <div className="flex items-center gap-2">
              <ChefHat className="h-5 w-5 text-[#E11D48]" />
              <span className="font-serif font-bold tracking-tight text-[#171717]">CraveBook</span>
            </div>
            <div className="flex items-center gap-1.5">
              {hasSavepoint && (
                <button
                  type="button"
                  onClick={resumeFromSavepoint}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-[#9F1239] hover:bg-rose-100 transition-colors"
                  title="Resume saved session"
                >
                  <Bookmark className="h-3 w-3 fill-[#E11D48] text-[#E11D48]" />
                  Resume
                </button>
              )}
              <DecoyButton
                variant="secondary"
                onClick={() => toggleSaveRecipe(selectedRecipe.id)}
                className="!py-1.5 !px-3 text-xs"
              >
                <Bookmark
                  className={`mr-1.5 h-3.5 w-3.5 ${
                    savedIds.includes(selectedRecipe.id) ? 'fill-[#E11D48] text-[#E11D48]' : ''
                  }`}
                />
                {savedIds.includes(selectedRecipe.id) ? 'Saved' : 'Save'}
              </DecoyButton>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-4xl px-3 sm:px-4 py-4 sm:py-7">
          <div className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-[0_12px_36px_rgba(28,25,23,0.06)]">
            <div className="relative h-60 sm:h-80 w-full overflow-hidden">
              <img
                src={selectedRecipe.image}
                alt={selectedRecipe.title}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = getRecipeFallbackImage(selectedRecipe);
                }}
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
              <span className="absolute left-3 sm:left-4 top-3 sm:top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#E11D48] shadow-sm">
                {selectedRecipe.category}
              </span>
              {selectedRecipe.cuisine && (
                <span className="absolute right-3 sm:right-4 top-3 sm:top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-medium text-[#171717] shadow-sm">
                  {selectedRecipe.cuisine}
                </span>
              )}
            </div>

            <div className="p-4 sm:p-8">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#525252]">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200/70 px-2.5 py-0.5 font-semibold text-amber-700">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {selectedRecipe.rating}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-4 w-4 text-stone-400" /> Prep: {selectedRecipe.prepTime} • Cook:{' '}
                  {selectedRecipe.cookTime}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-4 w-4 text-[#E11D48]" /> {selectedRecipe.calories}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Utensils className="h-4 w-4 text-stone-400" /> {selectedRecipe.servings}
                </span>
              </div>

              <h1
                id="recipe-detail-heading"
                tabIndex={-1}
                className="mt-3 font-serif text-2xl sm:text-4xl font-bold leading-tight text-[#171717] focus:outline-none"
              >
                {selectedRecipe.title}
              </h1>
              <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-[#525252]">
                {selectedRecipe.description}
              </p>

              {/* Built-in Interactive Cook Mode Strip: Portion Scaler + Simmer Timer */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAF8F5] p-3 sm:px-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    Portions
                  </span>
                  <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
                    {[1, 1.5, 2].map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => setPortionScale(mult)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          portionScale === mult
                            ? 'bg-[#E11D48] text-white shadow-sm'
                            : 'text-stone-600 hover:bg-stone-100'
                        }`}
                      >
                        {mult}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1">
                    <Timer className={`h-3.5 w-3.5 ${timerRunning ? 'text-[#E11D48] animate-pulse' : 'text-stone-500'}`} />
                    <span className="font-mono text-xs font-bold text-[#171717]">
                      {formatKitchenTimer(timerSeconds)}
                    </span>
                  </div>
                  {[5, 10, 15].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setTimerRunning(false);
                        setTimerSeconds(mins * 60);
                      }}
                      className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:border-rose-300 hover:text-[#E11D48]"
                    >
                      {mins}m
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#171717] px-2.5 py-1 text-xs font-semibold text-white hover:bg-stone-800"
                  >
                    {timerRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    <span>{timerRunning ? 'Pause' : 'Timer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerSeconds(600);
                    }}
                    aria-label="Reset kitchen timer"
                    className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-500 hover:text-[#171717]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="mt-8 grid gap-8 md:grid-cols-12">
                <div className="md:col-span-5">
                  <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                    <h2 className="font-serif text-lg font-bold text-[#171717]">
                      Ingredients
                    </h2>
                    <span className="text-[11px] font-medium text-stone-500">
                      {preppedCount}/{selectedRecipe.ingredients.length} prepped
                    </span>
                  </div>
                  <ul className="mt-4 space-y-2.5">
                    {selectedRecipe.ingredients.map((ing, idx) => {
                      const key = `${selectedRecipe.id}_${idx}`;
                      const checked = Boolean(checkedIngredients[key]);
                      return (
                        <li key={key}>
                          <button
                            type="button"
                            onClick={() => toggleIngredient(key)}
                            className="flex w-full items-start gap-2.5 rounded-lg p-1 -ml-1 text-left text-sm text-[#171717] hover:bg-stone-50 hover:text-[#E11D48] transition-colors"
                          >
                            <CheckCircle2
                              className={`mt-0.5 h-4 w-4 shrink-0 transition-colors ${
                                checked ? 'text-[#E11D48] fill-rose-50' : 'text-stone-300'
                              }`}
                            />
                            <span className={checked ? 'line-through text-stone-400' : ''}>
                              {scaleIngredientLine(ing, portionScale)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="md:col-span-7">
                  <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                    <h2 className="font-serif text-lg font-bold text-[#171717]">
                      Chef&apos;s Method
                    </h2>
                    <span className="text-[11px] text-stone-500">Tap step when done</span>
                  </div>
                  <ol className="mt-4 space-y-3.5">
                    {selectedRecipe.steps.map((step, idx) => {
                      const stepKey = `${selectedRecipe.id}_step_${idx}`;
                      const stepDone = Boolean(completedSteps[stepKey]);
                      return (
                        <li
                          key={idx}
                          onClick={() => toggleStepDone(stepKey)}
                          className={`flex cursor-pointer gap-3.5 rounded-xl border p-3.5 transition-all ${
                            stepDone
                              ? 'border-emerald-200 bg-emerald-50/50 opacity-75'
                              : 'border-stone-200/80 bg-[#FAF8F5]/80 hover:border-rose-200'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white transition-colors ${
                              stepDone ? 'bg-emerald-600' : 'bg-[#E11D48]'
                            }`}
                          >
                            {stepDone ? '✓' : idx + 1}
                          </span>
                          <p className={`text-sm leading-relaxed ${stepDone ? 'line-through text-stone-500' : 'text-[#171717]'}`}>
                            {step}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full overflow-y-auto overscroll-y-contain bg-[#FAF8F5] text-[#171717] font-sans">
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 sm:px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#E11D48] to-[#BE123C] text-white shadow-sm">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <span className="font-serif text-lg font-bold tracking-tight text-[#171717]">CraveBook</span>
              <span className="hidden sm:inline-block ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Test Kitchen
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasSavepoint && (
              <button
                type="button"
                onClick={resumeFromSavepoint}
                className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-[#9F1239] hover:bg-rose-100 transition-colors"
                title="Resume saved session"
              >
                <Bookmark className="h-3.5 w-3.5 fill-[#E11D48] text-[#E11D48]" />
                <span>Resume</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSavedOnly((s) => !s)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                showSavedOnly
                  ? 'border-[#E11D48] bg-rose-50 text-[#9F1239]'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${showSavedOnly ? 'fill-[#E11D48] text-[#E11D48]' : 'text-stone-500'}`} />
              <span>Saved ({savedIds.length})</span>
            </button>
            <DecoyButton
              variant="secondary"
              onClick={() => openRecipeDetail(FEATURED_INDIAN_RECIPE)}
              className="!py-1.5 !px-2.5 sm:!py-2 sm:!px-3 text-xs"
            >
              <Sparkles className="mr-1 sm:mr-1.5 h-3.5 w-3.5 text-[#E11D48]" />
              <span className="hidden sm:inline">Recipe of the Day</span>
              <span className="sm:hidden">Featured</span>
            </DecoyButton>
          </div>
        </div>
      </header>

      <section className="border-b border-stone-200/80 bg-gradient-to-b from-white via-[#FFFDFB] to-[#FAF8F5] px-3 sm:px-4 py-7 sm:py-12">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#BE123C] border border-rose-200/80">
            <Utensils className="h-3.5 w-3.5" /> Indian &amp; Indo-Chinese Restaurant Kitchen
          </span>
          <h1
            id="recipe-list-heading"
            tabIndex={-1}
            className="mt-3 font-serif text-3xl sm:text-5xl font-bold leading-tight text-[#171717] focus:outline-none"
          >
            What are you cooking tonight?
          </h1>
          <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-[#525252]">
            Tested homestyle &amp; restaurant curries, crisp dosas, dum biryanis, smoky Indo-Chinese wok bowls, and festive mithai.
          </p>

          <form onSubmit={handleSearchSubmit} className="mt-5 sm:mt-6 flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (val.trim().toLowerCase() === 'prodev') {
                    setAdminTrigger(true);
                  }
                }}
                placeholder="Search dishes or ingredients (e.g., paneer, hakka noodles)..."
                aria-label="Search recipes"
                className="w-full rounded-lg border border-neutral-300 bg-[#FAFAFA] py-2.5 sm:py-3 pl-10 pr-3 sm:pr-4 text-sm text-[#171717] placeholder-neutral-400 shadow-sm focus:border-[#E11D48] focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
            </div>
            <DecoyButton type="submit" className="shrink-0 py-2.5 sm:py-3 px-4 sm:px-5 text-xs sm:text-sm">
              Search
            </DecoyButton>
          </form>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-3 sm:px-4 py-5 sm:py-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3">
          <div className="flex max-w-full items-center gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  activeCategory === cat
                    ? 'bg-[#E11D48] text-white shadow-sm'
                    : 'bg-white text-[#525252] border border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <span className="shrink-0 text-xs font-medium text-[#525252]">
            Showing {filteredRecipes.length} recipes
          </span>
        </div>

        {filteredRecipes.length === 0 ? (
          <div className="mt-8 rounded-xl border border-neutral-200 bg-white p-8 sm:p-10 text-center">
            <p className="text-base font-medium text-[#171717]">
              No matching recipes found for &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <p className="mt-1 text-sm text-[#525252]">
              Try searching another dish like Paneer Butter Masala, Veg Manchurian, or Masala Dosa.
            </p>
            <DecoyButton
              variant="secondary"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('All');
                setShowSavedOnly(false);
              }}
              className="mt-4"
            >
              Show All Recipes
            </DecoyButton>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredRecipes.map((recipe) => (
              <article
                key={recipe.id}
                onClick={() => openRecipeDetail(recipe)}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-[0_4px_20px_rgba(28,25,23,0.05)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_14px_32px_rgba(28,25,23,0.1)]"
              >
                <div className="relative h-48 w-full overflow-hidden bg-neutral-100">
                  <img
                    src={recipe.image}
                    alt={recipe.title}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = getRecipeFallbackImage(recipe);
                    }}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <span className="absolute left-3 top-3 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#171717] shadow-sm">
                    {recipe.category}
                  </span>
                  <button
                    type="button"
                    aria-label={`Save ${recipe.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSaveRecipe(recipe.id);
                    }}
                    className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#171717] shadow-sm hover:bg-white"
                  >
                    <Bookmark
                      className={`h-4 w-4 ${
                        savedIds.includes(recipe.id) ? 'fill-[#E11D48] text-[#E11D48]' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between text-xs text-[#525252]">
                    <span className="font-medium text-[#525252]">
                      {recipe.cuisine || recipe.calories}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {recipe.rating.split(' ')[0]}
                    </span>
                  </div>

                  <h2 className="mt-2 text-lg font-semibold leading-snug text-[#171717] group-hover:text-[#E11D48]">
                    {recipe.title}
                  </h2>
                  <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#525252]">
                    {recipe.description}
                  </p>

                  <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3 text-xs text-[#525252]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {recipe.prepTime} + {recipe.cookTime}
                    </span>
                    <span className="font-semibold text-[#E11D48]">View Recipe →</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <footer className="mt-12 border-t border-neutral-200 bg-white py-6 text-center text-xs text-[#525252]">
        <p>© 2026 CraveBook Kitchen Collective. Nutrition values are estimated per serving.</p>
      </footer>
    </div>
  );
};

export default CraveBookHome;
