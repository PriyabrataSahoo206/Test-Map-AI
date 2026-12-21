import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { CategoryCarousel } from './components/CategoryCarousel';
import { FilterBar, type ActiveFilters } from './components/FilterBar';
import { DishCard } from './components/DishCard';
import { LocationModal } from './components/LocationModal';
import { AuthDrawer } from './components/AuthDrawer';
import { CartDrawer } from './components/CartDrawer';
import { OrderTracker } from './components/OrderTracker';
import { MatchDrawer } from './components/MatchDrawer';
import { SwiggyAttributionBadge } from './components/SwiggyAttributionBadge';
import type {
  CartItem,
  FeedbackSignal,
  RecommendResponse,
  SavedAddress,
  SwiggyCategory,
  SwiggyDish,
  SwiggyOrder,
  SwiggyUser,
  TasteVector,
  UserPreferences,
} from './shared/swiggyTypes';
import { firebaseAuth, signOutFirebase } from './lib/firebase';

const DEFAULT_PREFS: UserPreferences = {
  userId: 'guest_default',
  vec: { spice: 5, sour: 4.5, sweet: 3, salt: 5.5, richness: 5, texture: 5 },
  familiarIngredients: [],
  savedDishIds: [],
  dismissedDishIds: [],
  updatedAt: '',
};

const INITIAL_FILTERS: ActiveFilters = {
  category: 'all',
  diet: 'all',
  priceRange: 'all',
  minRating: 0,
  fastDelivery: false,
  sort: 'tastematch',
};

function computeMatchBadge(dish: SwiggyDish, prefs: UserPreferences): number {
  const axes: Array<keyof TasteVector> = ['spice', 'sour', 'sweet', 'salt', 'richness', 'texture'];
  const w: Record<keyof TasteVector, number> = {
    spice: 1.35,
    sour: 0.9,
    sweet: 0.85,
    salt: 0.85,
    richness: 1.2,
    texture: 0.95,
  };
  let sum = 0;
  let tw = 0;
  for (const a of axes) {
    const diff = Math.abs(dish.vec[a] - prefs.vec[a]) / 9;
    sum += w[a] * diff * diff;
    tw += w[a];
  }
  const sensory = Math.max(20, Math.min(100, (1 - Math.sqrt(sum / tw) * 1.15) * 100));
  return Math.max(15, Math.min(99, Math.round(sensory * 0.86 + dish.rating * 2.5)));
}

function TasteMapApp() {
  // Catalog & server state
  const [dishes, setDishes] = useState<SwiggyDish[]>([]);
  const [categories, setCategories] = useState<SwiggyCategory[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Location & Filters
  const [selectedArea, setSelectedArea] = useState('All Areas');
  const [selectedAddressLabel, setSelectedAddressLabel] = useState('All partner hubs');
  const [filters, setFilters] = useState<ActiveFilters>(INITIAL_FILTERS);
  const [searchText, setSearchText] = useState('');

  // Auth (Bearer JWT held strictly in JS memory — never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SwiggyUser | null>(null);

  // Cart & Orders
  const [guestCart, setGuestCart] = useState<Record<number, number>>({});
  const [serverCartItems, setServerCartItems] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<SwiggyOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Preferences & Drawers
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [locationOpen, setLocationOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [matchOpen, setMatchOpen] = useState(false);
  const [detailDish, setDetailDish] = useState<SwiggyDish | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const authHeaders = useCallback(
    (overrideToken?: string | null): Record<string, string> => {
      const t = overrideToken ?? token;
      return t
        ? { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }
        : { 'Content-Type': 'application/json' };
    },
    [token]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Fetch filtered dishes from Express SQLite API
  const fetchDishes = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const params = new URLSearchParams();
      if (selectedArea && selectedArea !== 'All Areas') params.set('area', selectedArea);
      if (filters.category !== 'all') params.set('category', filters.category);
      if (filters.diet !== 'all') params.set('diet', filters.diet);
      if (filters.priceRange === 'under_150') params.set('maxPrice', '149');
      if (filters.priceRange === '150_300') {
        params.set('minPrice', '150');
        params.set('maxPrice', '300');
      }
      if (filters.minRating > 0) params.set('minRating', String(filters.minRating));
      if (filters.fastDelivery) params.set('fastDelivery', 'true');
      if (filters.sort !== 'tastematch') params.set('sort', filters.sort);
      if (searchText.trim()) params.set('search', searchText.trim());

      const res = await fetch(`/api/dishes?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to load menu records.');
      const data = await res.json();
      setDishes(data.dishes || []);
      setCategories(data.meta?.categories || []);
      setAreas(data.meta?.areas || []);
      setTotalCount(data.meta?.totalCount || 0);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to connect to database.');
    } finally {
      setLoading(false);
    }
  }, [selectedArea, filters, searchText]);

  useEffect(() => {
    const id = window.setTimeout(() => void fetchDishes(), searchText ? 180 : 0);
    return () => window.clearTimeout(id);
  }, [fetchDishes, searchText]);

  // Fetch preferences
  const fetchPreferences = useCallback(async (overrideToken?: string | null) => {
    try {
      const res = await fetch('/api/preferences', {
        headers: overrideToken ? { Authorization: `Bearer ${overrideToken}` } : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        if (data.preferences) setPreferences(data.preferences);
      }
    } catch {
      // Keep current defaults
    }
  }, []);

  useEffect(() => {
    void fetchPreferences();
  }, [fetchPreferences]);

  // Sync Firebase Google session cleanly
  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth, async (fbUser) => {
      if (!fbUser || token) return;
      try {
        const idToken = await fbUser.getIdToken();
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        if (res.ok) {
          const data = await res.json();
          setToken(data.token);
          setUser(data.user);
          const cartRes = await fetch('/api/cart', {
            headers: { Authorization: `Bearer ${data.token}` },
          });
          if (cartRes.ok) {
            const c = await cartRes.json();
            setServerCartItems(c.cart?.items || []);
          }
          void fetchPreferences(data.token);
        }
      } catch {
        // Silent refresh failure
      }
    });
    return () => unsub();
  }, [token, fetchPreferences]);

  // Handle fresh login & merge guest cart into SQLite
  const handleAuthenticated = async (newToken: string, newUser: SwiggyUser) => {
    setToken(newToken);
    setUser(newUser);
    const pendingEntries = Object.entries(guestCart).filter(([, q]) => q > 0);
    if (pendingEntries.length > 0) {
      const syncRes = await fetch('/api/cart/sync', {
        method: 'POST',
        headers: authHeaders(newToken),
        body: JSON.stringify({
          items: pendingEntries.map(([dishId, quantity]) => ({
            dishId: Number(dishId),
            quantity,
          })),
        }),
      });
      if (syncRes.ok) {
        const data = await syncRes.json();
        setServerCartItems(data.cart?.items || []);
        setGuestCart({});
      }
    } else {
      const cartRes = await fetch('/api/cart', {
        headers: { Authorization: `Bearer ${newToken}` },
      });
      if (cartRes.ok) {
        const c = await cartRes.json();
        setServerCartItems(c.cart?.items || []);
      }
    }
    void fetchPreferences(newToken);
    showToast(`Signed in as ${newUser.displayName}`);
  };

  const handleLogout = async () => {
    await signOutFirebase();
    setToken(null);
    setUser(null);
    setServerCartItems([]);
    setOrders([]);
    showToast('Signed out');
  };

  const handleOpenOrders = async () => {
    if (!user || !token) {
      setAuthOpen(true);
      return;
    }
    setOrdersOpen(true);
    setLoadingOrders(true);
    try {
      const res = await fetch('/api/orders', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } finally {
      setLoadingOrders(false);
    }
  };

  // Cart item list (server-backed when signed in, reactive memory cart otherwise)
  const effectiveCartItems: CartItem[] = useMemo(() => {
    if (user && token) return serverCartItems;
    return Object.entries(guestCart)
      .filter(([, q]) => q > 0)
      .map(([idStr, quantity]) => {
        const id = Number(idStr);
        const dish = dishes.find((d) => d.id === id);
        if (!dish) return null;
        return { dishId: id, quantity, dish, lineTotal: dish.price * quantity };
      })
      .filter((x): x is CartItem => x !== null);
  }, [user, token, serverCartItems, guestCart, dishes]);

  const cartCount = useMemo(
    () => effectiveCartItems.reduce((sum, i) => sum + i.quantity, 0),
    [effectiveCartItems]
  );

  const getQty = useCallback(
    (dishId: number) => effectiveCartItems.find((i) => i.dishId === dishId)?.quantity || 0,
    [effectiveCartItems]
  );

  const handleUpdateQty = async (dish: SwiggyDish, nextQty: number) => {
    const qty = Math.max(0, Math.min(20, nextQty));
    if (user && token) {
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ dishId: dish.id, quantity: qty }),
      });
      if (res.ok) {
        const data = await res.json();
        setServerCartItems(data.cart?.items || []);
      }
    } else {
      setGuestCart((prev) => {
        const next = { ...prev };
        if (qty <= 0) delete next[dish.id];
        else next[dish.id] = qty;
        return next;
      });
    }
  };

  const handlePlaceOrder = async (payload: {
    deliveryArea: string;
    deliveryAddress: string;
    couponCode: string | null;
  }): Promise<SwiggyOrder> => {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not place order.');
    setServerCartItems([]);
    showToast(`Order #${data.order.id} placed!`);
    return data.order as SwiggyOrder;
  };

  const handleSaveAddress = async (addr: Omit<SavedAddress, 'id'>) => {
    if (!user || !token) return;
    const next: SavedAddress[] = [
      ...user.savedAddresses,
      { ...addr, id: `addr_${Date.now()}` },
    ];
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ savedAddresses: next, defaultArea: addr.area }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      showToast('Address saved to your account');
    }
  };

  const handleSavePreferences = async (vec: TasteVector, familiarIngredients: string[]) => {
    const res = await fetch('/api/preferences', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ vec, familiarIngredients }),
    });
    if (res.ok) {
      const data = await res.json();
      setPreferences(data.preferences);
      showToast('Taste Passport updated');
    }
  };

  const handleFeedback = async (dishId: number, signal: FeedbackSignal) => {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ dishId, signal }),
    });
    if (res.ok) {
      const data = await res.json();
      setPreferences(data.preferences);
      showToast('Palate profile updated & matches refreshed');
    }
  };

  const handleRunRecommend = async (payload: {
    area: string;
    budget: number;
    meal: string;
    diet: string;
    familiarQuery: string;
  }): Promise<RecommendResponse> => {
    const res = await fetch('/api/recommend', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Recommendation failed.');
    setPreferences(data.preferences);
    return data as RecommendResponse;
  };

  const availableIngredients = useMemo(() => {
    const set = new Set<string>();
    for (const d of dishes) {
      for (const ing of d.ingredients) set.add(ing.toLowerCase());
    }
    return Array.from(set).sort();
  }, [dishes]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.category !== 'all') n++;
    if (filters.diet !== 'all') n++;
    if (filters.priceRange !== 'all') n++;
    if (filters.minRating > 0) n++;
    if (filters.fastDelivery) n++;
    if (filters.sort !== 'tastematch') n++;
    return n;
  }, [filters]);

  const rankedDishes = useMemo(() => {
    const enriched = dishes.map((dish) => ({
      dish,
      matchScore: computeMatchBadge(dish, preferences),
    }));
    if (filters.sort === 'tastematch') {
      enriched.sort((a, b) => b.matchScore - a.matchScore);
    }
    return enriched;
  }, [dishes, preferences, filters.sort]);

  const topMatchesShelf = useMemo(() => {
    return [...dishes]
      .map((dish) => ({ dish, matchScore: computeMatchBadge(dish, preferences) }))
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 4);
  }, [dishes, preferences]);

  return (
    <div id="top" className="min-h-screen bg-white text-[#02060C]/92">
      <Navbar
        selectedArea={selectedArea}
        selectedAddressLabel={selectedAddressLabel}
        searchText={searchText}
        onSearchChange={setSearchText}
        onOpenLocation={() => setLocationOpen(true)}
        onOpenPassport={() => setMatchOpen(true)}
        onOpenOrders={handleOpenOrders}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onLogout={handleLogout}
        user={user}
        cartCount={cartCount}
      />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 pb-20">
        {/* Mobile search bar */}
        <div className="lg:hidden pt-4">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#686B78] absolute left-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search dishes, restaurants or ingredients…"
              aria-label="Search dishes, restaurants or ingredients"
              className="w-full h-10 pl-10 pr-9 rounded-lg bg-[#F5F5F6] border border-[#E9E9EB] text-sm focus:outline-none focus:bg-white focus:border-[#102D2B]"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
                className="absolute right-2.5 w-6 h-6 rounded-full hover:bg-black/8 flex items-center justify-center text-[#686B78] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Stage 01 Discover — Mandatory Swiggy Builders Club Attribution + Required Copy */}
        <section className="my-6 rounded-2xl bg-[#FFEDE3] border border-[#FAD2BB] p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <h1 className="font-display text-[24px] sm:text-[28px] font-extrabold tracking-tight text-[#02060C] leading-[1.12]">
                Discover food that fits your palate
              </h1>
              <SwiggyAttributionBadge size="standard" tone="light" />
            </div>
            <p className="text-[14px] text-[#02060C]/80 leading-[1.45]">
              Order food with Swiggy — Browse restaurants and order food through Swiggy, right here in TasteMap AI.
            </p>
            <p className="text-[12px] text-[#686B78]">
              Explore {totalCount || 45} database dishes ranked against your 6-axis Taste Passport with concise grounded explanations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMatchOpen(true)}
            className="h-11 px-6 rounded-xl bg-[#FF5200] hover:bg-[#FC8019] text-white font-display text-[14px] font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
          >
            <Sparkles className="w-4 h-4" />
            Open Match For You
          </button>
        </section>

        {/* Category Carousel */}
        <CategoryCarousel
          categories={categories}
          selectedCategory={filters.category}
          onSelectCategory={(category) => setFilters((prev) => ({ ...prev, category }))}
        />

        {/* Match For You Top Shelf */}
        {topMatchesShelf.length > 0 && activeFilterCount === 0 && !searchText && (
          <section className="pt-4 pb-7 border-b border-[#E9E9EB]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-[22px] sm:text-[24px] font-extrabold tracking-tight text-[#02060C] leading-[1.1]">
                Top picks for your palate
              </h2>
              <button
                type="button"
                onClick={() => setMatchOpen(true)}
                className="text-[13px] font-bold text-[#FF5200] hover:underline cursor-pointer"
              >
                Tune Passport →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {topMatchesShelf.map(({ dish, matchScore }) => (
                <DishCard
                  key={`match-${dish.id}`}
                  dish={dish}
                  matchScore={matchScore}
                  quantity={getQty(dish.id)}
                  onUpdateQty={handleUpdateQty}
                  onSelectDish={setDetailDish}
                />
              ))}
            </div>
          </section>
        )}

        {/* Section Heading + Sticky Filter Bar */}
        <section className="pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <h2 className="font-display text-[22px] sm:text-[24px] font-extrabold tracking-tight text-[#02060C] leading-[1.1]">
              {filters.category !== 'all'
                ? `${filters.category} dishes`
                : selectedArea !== 'All Areas'
                  ? `Top dishes in ${selectedArea}`
                  : 'All dishes & partner restaurants'}
            </h2>
            <span className="text-[13px] font-medium text-[#686B78] tabular-nums">
              {rankedDishes.length} dish{rankedDishes.length === 1 ? '' : 'es'}
            </span>
          </div>

          <FilterBar
            filters={filters}
            activeCount={activeFilterCount}
            onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
            onClearAll={() => {
              setFilters(INITIAL_FILTERS);
              setSearchText('');
            }}
          />

          {/* Catalog Grid */}
          <div className="mt-6">
            {loading ? (
              <div className="py-20 flex flex-col items-center gap-3 text-[#686B78]">
                <Loader2 className="w-7 h-7 animate-spin text-[#FF5200]" />
                <span className="text-sm font-medium">Loading live database dishes…</span>
              </div>
            ) : apiError ? (
              <div className="rounded-2xl bg-[#FDF2F1] border border-[#F5C6C2] p-6 flex items-center gap-3 text-[#B9382C]">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span className="text-sm font-medium">{apiError}</span>
              </div>
            ) : rankedDishes.length === 0 ? (
              <div className="rounded-2xl bg-[#FDF5EE] border border-[#FAD2BB] p-12 text-center space-y-3">
                <h3 className="font-display text-lg font-extrabold text-[#02060C]">
                  No dishes matched those filters
                </h3>
                <p className="text-sm text-[#686B78]">
                  Try clearing a filter chip or switching to All Areas.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFilters(INITIAL_FILTERS);
                    setSelectedArea('All Areas');
                    setSearchText('');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#FF5200] text-white text-sm font-bold cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-8">
                {rankedDishes.map(({ dish, matchScore }) => (
                  <DishCard
                    key={dish.id}
                    dish={dish}
                    matchScore={matchScore}
                    quantity={getQty(dish.id)}
                    onUpdateQty={handleUpdateQty}
                    onSelectDish={setDetailDish}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Sticky floating cart bar on mobile when cart has items */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed bottom-4 inset-x-4 z-30 sm:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full h-12 px-5 rounded-xl bg-[#1BA672] text-white font-display font-bold text-sm flex items-center justify-between shadow-lg cursor-pointer"
          >
            <span className="tabular-nums">{cartCount} item(s) added</span>
            <span className="inline-flex items-center gap-1.5">
              View Cart <ShoppingBag className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* Distinct TasteMap AI Footer with compliant Swiggy attribution */}
      <footer className="bg-[#F5F5F7] border-t border-[#E9E9EB] mt-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-[10px] bg-[#102D2B] text-white font-display font-extrabold text-base flex items-center justify-center shrink-0">
                t
              </span>
              <span className="font-display text-lg font-extrabold text-[#102D2B]">
                TasteMap <span className="text-[#FF5200]">AI</span>
              </span>
            </div>
            <SwiggyAttributionBadge size="standard" tone="light" />
          </div>
          <p className="text-xs text-[#686B78] max-w-xl leading-relaxed">
            TasteMap AI is an independent student food-discovery app connected to live SQLite records ({totalCount || 45} dishes). Confirm food allergies directly with the restaurant before ordering.
          </p>
        </div>
      </footer>

      {/* Dish Detail Modal (Stage 02 Choose attribution badge inside modal) */}
      {detailDish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-[#02060C]/50" onClick={() => setDetailDish(null)} />
          <div className="relative z-10 bg-white rounded-2xl max-w-[460px] w-full overflow-hidden shadow-2xl">
            <div className="relative h-52 bg-[#FDF5EE]">
              <img src={detailDish.imageUrl} alt={detailDish.name} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setDetailDish(null)}
                aria-label="Close dish details"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white text-[#02060C] flex items-center justify-center shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-[#102D2B]"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#02060C]/85 to-transparent" />
              <span className="absolute bottom-3 left-4 px-2.5 py-1 rounded-md bg-[#102D2B] text-white text-xs font-bold tabular-nums">
                {computeMatchBadge(detailDish, preferences)}% TasteFit
              </span>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl font-extrabold text-[#02060C]">
                    {detailDish.name}
                  </h3>
                  <p className="text-xs text-[#686B78] mt-0.5">
                    {detailDish.restaurant} · {detailDish.area}
                  </p>
                </div>
                <span className="font-display text-lg font-extrabold tabular-nums">
                  ₹{detailDish.price}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs font-semibold text-[#02060C]/85">
                <span className="w-4 h-4 rounded-full bg-[#1BA672] text-white inline-flex items-center justify-center">
                  <Star className="w-2.5 h-2.5" fill="currentColor" />
                </span>
                <span>{detailDish.rating.toFixed(1)}</span>
                <span className="text-[#686B78]">•</span>
                <span>{detailDish.deliveryTimeRange}</span>
                <span className="text-[#686B78]">•</span>
                <span className="capitalize">{detailDish.diet}</span>
              </div>

              <p className="text-sm text-[#686B78] leading-relaxed">{detailDish.description}</p>
              <div className="text-xs text-[#686B78]">
                <strong className="text-[#02060C]/85">Ingredients:</strong>{' '}
                {detailDish.ingredients.join(', ')}
              </div>
              {detailDish.allergens.length > 0 && (
                <div className="text-xs text-[#B9382C]">
                  <strong>Allergens:</strong> {detailDish.allergens.join(', ')}
                </div>
              )}

              {/* Stage 02 Choose — Mandatory Swiggy Builders Club attribution badge */}
              <div className="pt-2 border-t border-[#F0F0F2]">
                <SwiggyAttributionBadge size="compact" tone="light" className="bg-transparent" />
              </div>

              <button
                type="button"
                onClick={() => {
                  void handleUpdateQty(detailDish, getQty(detailDish.id) + 1);
                  setDetailDish(null);
                  showToast(`Added ${detailDish.name} to cart`);
                }}
                className="w-full h-11 rounded-xl bg-[#1BA672] hover:bg-[#158F62] text-white font-display font-extrabold text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1BA672]"
              >
                ADD TO CART · ₹{detailDish.price}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawers & Modals */}
      <LocationModal
        open={locationOpen}
        onClose={() => setLocationOpen(false)}
        areas={areas}
        selectedArea={selectedArea}
        selectedAddressLabel={selectedAddressLabel}
        savedAddresses={user?.savedAddresses || []}
        isSignedIn={Boolean(user)}
        onSelectLocation={(area, label) => {
          setSelectedArea(area);
          setSelectedAddressLabel(label);
        }}
        onSaveAddress={handleSaveAddress}
      />

      <AuthDrawer
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={effectiveCartItems}
        user={user}
        selectedArea={selectedArea}
        selectedAddressLabel={selectedAddressLabel}
        onUpdateQty={handleUpdateQty}
        onRequireAuth={() => setAuthOpen(true)}
        onPlaceOrder={handlePlaceOrder}
        onViewOrders={handleOpenOrders}
      />

      <OrderTracker
        open={ordersOpen}
        onClose={() => setOrdersOpen(false)}
        orders={orders}
        loading={loadingOrders}
      />

      <MatchDrawer
        open={matchOpen}
        onClose={() => setMatchOpen(false)}
        areas={areas}
        selectedArea={selectedArea}
        preferences={preferences}
        availableIngredients={availableIngredients}
        getQty={getQty}
        onAddDish={handleUpdateQty}
        onSavePreferences={handleSavePreferences}
        onFeedback={handleFeedback}
        onRunRecommend={handleRunRecommend}
      />

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-5 py-2.5 rounded-full bg-[#02060C] text-white text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TasteMapApp />
    </ErrorBoundary>
  );
}
