import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Droplets,
  Flame,
  HelpCircle,
  Loader2,
  Plus,
  Sparkles,
  ThumbsDown,
  X,
} from 'lucide-react';
import {
  SENSORY_AXES,
  type FeedbackSignal,
  type RecommendResponse,
  type SwiggyDish,
  type TasteVector,
  type UserPreferences,
} from '../shared/swiggyTypes';
import { validateRecommendInputs } from '../shared/tastemapValidation';
import { SwiggyAttributionBadge } from './SwiggyAttributionBadge';

interface MatchDrawerProps {
  open: boolean;
  onClose: () => void;
  areas: string[];
  selectedArea: string;
  preferences: UserPreferences;
  availableIngredients: string[];
  getQty: (dishId: number) => number;
  onAddDish: (dish: SwiggyDish, qty: number) => void;
  onSavePreferences: (vec: TasteVector, familiarIngredients: string[]) => Promise<void>;
  onFeedback: (dishId: number, signal: FeedbackSignal) => Promise<void>;
  onRunRecommend: (payload: {
    area: string;
    budget: number;
    meal: string;
    diet: string;
    familiarQuery: string;
  }) => Promise<RecommendResponse>;
}

export const MatchDrawer: React.FC<MatchDrawerProps> = ({
  open,
  onClose,
  areas,
  selectedArea,
  preferences,
  availableIngredients,
  getQty,
  onAddDish,
  onSavePreferences,
  onFeedback,
  onRunRecommend,
}) => {
  const [tab, setTab] = useState<'match' | 'passport'>('match');
  const [area, setArea] = useState(selectedArea === 'All Areas' ? 'All Areas' : selectedArea);
  const [budget, setBudget] = useState('220');
  const [meal, setMeal] = useState('all');
  const [diet, setDiet] = useState('any');
  const [familiarQuery, setFamiliarQuery] = useState('');
  const [touched, setTouched] = useState(false);

  const [vec, setVec] = useState<TasteVector>(preferences.vec);
  const [familiar, setFamiliar] = useState<string[]>(preferences.familiarIngredients);

  const [running, setRunning] = useState(false);
  const [savingPassport, setSavingPassport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [busyFeedback, setBusyFeedback] = useState<string | null>(null);

  useEffect(() => {
    setVec(preferences.vec);
    setFamiliar(preferences.familiarIngredients);
  }, [preferences]);

  useEffect(() => {
    if (selectedArea && open) setArea(selectedArea);
  }, [selectedArea, open]);

  if (!open) return null;

  const validation = validateRecommendInputs({ area, budget, meal, diet, familiarQuery });

  const handleFindMatches = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTouched(true);
    setError(null);
    if (!validation.valid) return;
    setRunning(true);
    try {
      const data = await onRunRecommend({
        area,
        budget: Number(budget),
        meal,
        diet,
        familiarQuery: familiarQuery.trim(),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate matches.');
    } finally {
      setRunning(false);
    }
  };

  const handleSave = async () => {
    setSavingPassport(true);
    try {
      await onSavePreferences(vec, familiar);
      setTab('match');
    } finally {
      setSavingPassport(false);
    }
  };

  const handleTapFeedback = async (dishId: number, signal: FeedbackSignal) => {
    setBusyFeedback(`${dishId}:${signal}`);
    try {
      await onFeedback(dishId, signal);
      if (result) {
        const refreshed = await onRunRecommend({
          area,
          budget: Number(budget) || 250,
          meal,
          diet,
          familiarQuery: familiarQuery.trim(),
        });
        setResult(refreshed);
      }
    } finally {
      setBusyFeedback(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#02060C]/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-[540px] bg-white h-full shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-5 bg-[#FDF5EE] border-b border-[#FAD2BB] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[10px] bg-[#102D2B] text-white font-display font-extrabold text-base flex items-center justify-center shrink-0">
              t
            </span>
            <div>
              <h2 className="font-display text-xl font-extrabold text-[#02060C]/92">
                Match For You
              </h2>
              <p className="text-xs text-[#686B78]">
                TasteMap AI · 6-Axis Palate Engine
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Match For You drawer"
            className="w-9 h-9 rounded-full hover:bg-[#FFEDE3] flex items-center justify-center text-[#02060C]/70 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-6 pt-3 flex gap-5 border-b border-black/8">
          <button
            type="button"
            onClick={() => setTab('match')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'match'
                ? 'border-[#FF5200] text-[#FF5200]'
                : 'border-transparent text-[#686B78] hover:text-[#02060C]'
            }`}
          >
            AI Matches
          </button>
          <button
            type="button"
            onClick={() => setTab('passport')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'passport'
                ? 'border-[#FF5200] text-[#FF5200]'
                : 'border-transparent text-[#686B78] hover:text-[#02060C]'
            }`}
          >
            Taste Passport (6-Axis)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'passport' ? (
            <div className="space-y-6">
              <p className="text-sm text-[#686B78]">
                Tune your 6-axis sensory vector. Every one-tap feedback button updates these values automatically in the database.
              </p>
              <div className="space-y-4">
                {SENSORY_AXES.map((axis) => (
                  <div key={axis.key} className="space-y-1.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-[#02060C]/90">
                        {axis.label}{' '}
                        <span className="text-xs font-normal text-[#686B78]">
                          ({axis.lowLabel} → {axis.highLabel})
                        </span>
                      </span>
                      <span className="text-sm font-bold text-[#FF5200] tabular-nums">
                        {vec[axis.key].toFixed(1)}/10
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.1}
                      value={vec[axis.key]}
                      onChange={(e) => setVec((p) => ({ ...p, [axis.key]: Number(e.target.value) }))}
                      className="swiggy-slider"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 pt-3 border-t border-black/8">
                <div className="text-sm font-bold text-[#02060C]/90">
                  Preferred Database Ingredients
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableIngredients.slice(0, 22).map((ing) => {
                    const selected = familiar.includes(ing);
                    return (
                      <button
                        key={ing}
                        type="button"
                        onClick={() =>
                          setFamiliar((prev) =>
                            prev.includes(ing) ? prev.filter((x) => x !== ing) : [...prev, ing]
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#FFEDE3] border-[#FAD2BB] text-[#FF5200]'
                            : 'bg-white border-black/12 text-[#686B78] hover:border-black/28'
                        }`}
                      >
                        {ing}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={savingPassport}
                onClick={handleSave}
                className="w-full h-11 rounded-xl bg-[#FF5200] hover:bg-[#FC8019] text-white font-display text-sm font-extrabold cursor-pointer disabled:opacity-55 inline-flex items-center justify-center gap-2"
              >
                {savingPassport && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Taste Passport
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleFindMatches} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#686B78]">Area</span>
                    <select
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
                    >
                      <option value="All Areas">All Areas</option>
                      {areas.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#686B78]">Max Budget (₹)</span>
                    <input
                      type="number"
                      min={40}
                      max={2000}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-black/15 text-sm tabular-nums focus:outline-none focus:border-[#FF5200]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#686B78]">Meal</span>
                    <select
                      value={meal}
                      onChange={(e) => setMeal(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
                    >
                      <option value="all">Any meal</option>
                      <option value="breakfast">Breakfast</option>
                      <option value="lunch">Lunch</option>
                      <option value="snack">Snack</option>
                      <option value="dinner">Dinner</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#686B78]">Diet</span>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
                    >
                      <option value="any">Any diet</option>
                      <option value="veg">Pure Veg</option>
                      <option value="vegan">Vegan</option>
                      <option value="egg">Eggetarian</option>
                      <option value="non-veg">Non-veg</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#686B78]">
                    Craving or ingredient note (optional)
                  </span>
                  <input
                    type="text"
                    value={familiarQuery}
                    onChange={(e) => setFamiliarQuery(e.target.value)}
                    placeholder="e.g. curd, light dal, crispy dosa"
                    className="w-full h-10 px-3 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
                  />
                  {touched && validation.errors.familiarQuery && (
                    <span className="text-xs text-[#B9382C] block">{validation.errors.familiarQuery}</span>
                  )}
                </label>

                <button
                  type="submit"
                  disabled={running}
                  className="w-full h-11 rounded-xl bg-[#FF5200] hover:bg-[#FC8019] text-white font-display text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
                >
                  {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Find Best Matches
                </button>
              </form>

              {error && (
                <div className="rounded-xl bg-[#FDF2F1] border border-[#F5C6C2] p-3 text-xs text-[#B9382C] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {result?.reasonError && (
                <div className="rounded-xl bg-[#FDF5EE] border border-[#FAD2BB] p-3 text-xs text-[#7A3514]">
                  {result.reasonError}
                </div>
              )}

              {result && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#686B78]">
                    <span className="font-bold text-[#02060C]/90">
                      {result.recommendations.length} matched dishes
                    </span>
                    {result.geminiStatus === 'ok' && (
                      <span className="text-[#1BA672] font-semibold">
                        Grounded by {result.model}
                      </span>
                    )}
                  </div>

                  {result.recommendations.slice(0, 6).map((dish) => {
                    const qty = getQty(dish.id);
                    return (
                      <article
                        key={dish.id}
                        className="rounded-2xl border border-black/10 p-4 space-y-2.5 bg-white"
                      >
                        <div className="flex items-start gap-3">
                          <img
                            src={dish.imageUrl}
                            alt={dish.name}
                            className="w-16 h-16 rounded-xl object-cover shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-full bg-[#FFEDE3] text-[#FF5200] text-[11px] font-bold tabular-nums">
                                {dish.matchScore}% Match
                              </span>
                              <span className="font-display text-sm font-extrabold tabular-nums">
                                ₹{dish.price}
                              </span>
                            </div>
                            <h3 className="font-display text-sm font-bold text-[#02060C]/92 mt-1 truncate">
                              {dish.name}
                            </h3>
                            <p className="text-xs text-[#686B78] truncate">
                              {dish.restaurant} · {dish.area}
                            </p>
                          </div>
                        </div>

                        {dish.reasonText && (
                          <div className="rounded-lg bg-[#FDF5EE] px-3 py-2 text-xs text-[#02060C]/85 leading-relaxed">
                            {dish.reasonText}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                ['matches', 'Match', Check],
                                ['too_spicy', 'Spicy', Flame],
                                ['too_oily', 'Oily', Droplets],
                                ['not_familiar', 'New', HelpCircle],
                                ['not_for_me', 'Skip', ThumbsDown],
                              ] as const
                            ).map(([sig, lbl, Icon]) => (
                              <button
                                key={sig}
                                type="button"
                                disabled={busyFeedback !== null}
                                onClick={() => handleTapFeedback(dish.id, sig)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-black/10 text-[11px] font-medium text-[#686B78] hover:border-[#FAD2BB] hover:bg-[#FDF5EE] hover:text-[#FF5200] cursor-pointer disabled:opacity-50"
                              >
                                <Icon className="w-3 h-3" />
                                {lbl}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => onAddDish(dish, qty + 1)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-[#1BA672]/50 text-[#1BA672] text-xs font-extrabold hover:bg-[#F3FAF7] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1BA672]"
                          >
                            <Plus className="w-3 h-3" />
                            {qty > 0 ? `ADD (${qty})` : 'ADD'}
                          </button>
                        </div>

                        {/* Stage 02 Choose — Mandatory Swiggy Builders Club attribution badge */}
                        <div className="pt-2 border-t border-[#F0F0F2]">
                          <SwiggyAttributionBadge size="compact" tone="light" className="bg-transparent" />
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
