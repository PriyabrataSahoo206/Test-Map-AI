import crypto from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CartItem,
  CartSummary,
  DietType,
  FeedbackSignal,
  MealType,
  RecommendedDish,
  SavedAddress,
  SensoryAxis,
  SwiggyCategory,
  SwiggyDish,
  SwiggyOrder,
  SwiggyUser,
  TasteVector,
  UserPreferences,
} from '../shared/swiggyTypes.ts';

function resolveDatabasePath(): string {
  const raw = process.env.DATABASE_URL?.trim() || '';
  if (raw.startsWith('sqlite:///')) {
    const file = raw.slice('sqlite:///'.length);
    return path.resolve(process.cwd(), path.basename(file) || 'tastemap.db');
  }
  return path.resolve(process.cwd(), 'tastemap.db');
}

export const DB_PATH = resolveDatabasePath();
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const AXES: SensoryAxis[] = ['spice', 'sour', 'sweet', 'salt', 'richness', 'texture'];

const DEFAULT_VECTOR: TasteVector = {
  spice: 5.0,
  sour: 4.5,
  sweet: 3.0,
  salt: 5.5,
  richness: 5.0,
  texture: 5.0,
};

const CATEGORY_ORDER: ReadonlyArray<{ id: string; label: string; imageUrl: string }> = [
  { id: 'Biryani', label: 'Biryani', imageUrl: '/images/biryani.jpg' },
  { id: 'North Indian', label: 'North Indian', imageUrl: '/images/north_indian.jpg' },
  { id: 'Rolls', label: 'Rolls', imageUrl: '/images/rolls.jpg' },
  { id: 'Thali', label: 'Thali', imageUrl: '/images/thali.jpg' },
  { id: 'South Indian', label: 'South Indian', imageUrl: '/images/south_indian.jpg' },
  { id: 'Chinese', label: 'Chinese', imageUrl: '/images/rolls.jpg' },
  { id: 'Beverages', label: 'Beverages', imageUrl: '/images/desserts_drinks.jpg' },
];

function clampAxis(n: number): number {
  if (!Number.isFinite(n)) return 5;
  return Math.round(Math.max(1, Math.min(10, n)) * 10) / 10;
}

function classifyCategory(name: string, region: string, meals: string[]): string {
  const lower = name.toLowerCase();
  if (lower.includes('biryani') || lower.includes('pulao')) return 'Biryani';
  if (lower.includes('momo') || lower.includes('fried rice') || lower.includes('manchurian') || lower.includes('noodle') || lower.includes('thukpa') || lower.includes('maggi')) return 'Chinese';
  if (lower.includes('roll') || lower.includes('pav') || lower.includes('toast') || lower.includes('ghugni')) return 'Rolls';
  if (lower.includes('chai') || lower.includes('lassi') || lower.includes('rasam') || lower.includes('soup') || lower.includes('dhokla') || lower.includes('churma')) return 'Beverages';
  if (lower.includes('thali') || lower.includes('khichdi') || lower.includes('khichuri') || lower.includes('pakhala') || lower.includes('dalma') || lower.includes('santula') || lower.includes('litti') || lower.includes('bhakri') || lower.includes('poha')) return 'Thali';
  if (region === 'South Indian' || lower.includes('dosa') || lower.includes('idli') || lower.includes('bisi bele') || lower.includes('curd rice') || lower.includes('parotta')) return 'South Indian';
  if (meals.includes('breakfast') && !lower.includes('kulcha')) return 'South Indian';
  return 'North Indian';
}

function categoryImageUrl(category: string): string {
  const found = CATEGORY_ORDER.find((c) => c.id === category);
  return found ? found.imageUrl : '/images/north_indian.jpg';
}

function deriveOfferLabel(price: number, id: number): { label: string; hasOffer: boolean } {
  if (price <= 115) return { label: `ITEMS AT ₹${price}`, hasOffer: true };
  if (id % 3 === 0) return { label: '20% OFF UPTO ₹60', hasOffer: true };
  if (id % 4 === 1) return { label: `FLAT ₹30 OFF`, hasOffer: true };
  if (price <= 165) return { label: `MEAL AT ₹${price}`, hasOffer: false };
  return { label: '15% OFF ABOVE ₹199', hasOffer: true };
}

function ensureSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS swiggy_users (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      photo_url TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'google',
      default_area TEXT NOT NULL DEFAULT 'All Areas',
      saved_addresses_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS carts (
      user_id TEXT NOT NULL,
      dish_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, dish_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      discount INTEGER NOT NULL,
      total INTEGER NOT NULL,
      coupon_code TEXT,
      delivery_area TEXT NOT NULL,
      delivery_address TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'UPI / Pay on Delivery',
      status TEXT NOT NULL DEFAULT 'Confirmed',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY,
      spice REAL NOT NULL DEFAULT 5.0,
      sour REAL NOT NULL DEFAULT 4.5,
      sweet REAL NOT NULL DEFAULT 3.0,
      salt REAL NOT NULL DEFAULT 5.5,
      richness REAL NOT NULL DEFAULT 5.0,
      texture REAL NOT NULL DEFAULT 5.0,
      familiar_ingredients_json TEXT NOT NULL DEFAULT '[]',
      saved_dish_ids_json TEXT NOT NULL DEFAULT '[]',
      dismissed_dish_ids_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_otps (
      email TEXT PRIMARY KEY,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}

ensureSchema();

interface RawDishRow {
  id: number;
  restaurant_id: number;
  restaurant_name: string;
  restaurant_address: string;
  restaurant_rating: number;
  area: string;
  name: string;
  description: string;
  cuisine_region: string;
  meal_types_json: string;
  dietary_type: string;
  is_jain_friendly: number;
  is_gluten_free: number;
  ingredients_json: string;
  allergens_json: string;
  taste_vector_json: string;
  price: number;
  prep_minutes: number;
  is_available: number;
  data_confidence: string;
  community_positive_count: number;
  community_total_count: number;
}

function mapDishRow(row: RawDishRow): SwiggyDish {
  const meals = (JSON.parse(row.meal_types_json || '[]') as string[]).filter((m): m is MealType =>
    ['breakfast', 'lunch', 'snack', 'dinner', 'late_night'].includes(m)
  );
  const rawVec = JSON.parse(row.taste_vector_json || '{}') as Record<string, number>;
  const scale10 = (v: number) => clampAxis(Number.isFinite(v) ? (v <= 1 ? v * 10 : v) : 5);
  const category = classifyCategory(row.name, row.cuisine_region, meals);
  const offer = deriveOfferLabel(row.price, row.id);
  const dietRaw = String(row.dietary_type || 'veg').toLowerCase().replace('_', '-');
  const diet: DietType = dietRaw === 'vegan' || dietRaw === 'egg' || dietRaw === 'non-veg' ? dietRaw : 'veg';

  const deliveryMin = Math.max(15, row.prep_minutes + 5);
  const deliveryMax = deliveryMin + 8;

  return {
    id: row.id,
    dishKey: `dish_${String(row.id).padStart(2, '0')}`,
    restaurantId: row.restaurant_id,
    restaurant: row.restaurant_name,
    restaurantAddress: row.restaurant_address,
    name: row.name,
    description: row.description,
    cuisineRegion: row.cuisine_region,
    category,
    meal: meals.length ? meals : ['lunch'],
    diet,
    isJainFriendly: Boolean(row.is_jain_friendly),
    isGlutenFree: Boolean(row.is_gluten_free),
    ingredients: JSON.parse(row.ingredients_json || '[]') as string[],
    allergens: JSON.parse(row.allergens_json || '[]') as string[],
    vec: {
      spice: scale10(rawVec.spice),
      sour: scale10(rawVec.sourness ?? rawVec.sour),
      sweet: scale10(rawVec.sweetness ?? rawVec.sweet),
      salt: scale10(rawVec.saltiness ?? rawVec.salt),
      richness: scale10(rawVec.richness),
      texture: scale10(rawVec.texture),
    },
    price: row.price,
    prepMinutes: row.prep_minutes,
    deliveryTimeRange: `${deliveryMin}-${deliveryMax} mins`,
    offerLabel: offer.label,
    hasOffer: offer.hasOffer,
    area: row.area,
    available: Boolean(row.is_available),
    confidence: String(row.data_confidence).toUpperCase() === 'VERIFIED' ? 'VERIFIED' : 'ESTIMATED',
    rating: Number(row.restaurant_rating) || 4.3,
    imageUrl: categoryImageUrl(category),
    communityPositiveCount: row.community_positive_count || 0,
    communityTotalCount: row.community_total_count || 0,
  };
}

export function getAllDishes(): SwiggyDish[] {
  const rows = db.prepare(`
    SELECT
      d.*,
      r.name AS restaurant_name,
      r.address AS restaurant_address,
      r.rating AS restaurant_rating
    FROM dishes d
    JOIN restaurants r ON d.restaurant_id = r.id
    ORDER BY d.id ASC
  `).all() as unknown as RawDishRow[];
  return rows.map(mapDishRow);
}

export function getDishById(dishId: number): SwiggyDish | null {
  const row = db.prepare(`
    SELECT
      d.*,
      r.name AS restaurant_name,
      r.address AS restaurant_address,
      r.rating AS restaurant_rating
    FROM dishes d
    JOIN restaurants r ON d.restaurant_id = r.id
    WHERE d.id = ?
  `).get(dishId) as unknown as RawDishRow | undefined;
  return row ? mapDishRow(row) : null;
}

export function getCategoriesWithCounts(): SwiggyCategory[] {
  const dishes = getAllDishes();
  const counts = new Map<string, number>();
  for (const d of dishes) {
    counts.set(d.category, (counts.get(d.category) || 0) + 1);
  }
  return CATEGORY_ORDER.map((cat) => ({
    ...cat,
    count: counts.get(cat.id) || 0,
  }));
}

export function queryDishes(filters: {
  area?: string;
  category?: string;
  diet?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  fastDelivery?: boolean;
  offersOnly?: boolean;
  spice?: 'all' | 'mild' | 'medium' | 'bold';
  sort?: string;
  search?: string;
}): SwiggyDish[] {
  let list = getAllDishes().filter((d) => d.available);

  if (filters.area && filters.area.toLowerCase() !== 'all' && filters.area.toLowerCase() !== 'all areas') {
    const targetArea = filters.area.trim().toLowerCase();
    list = list.filter((d) => d.area.toLowerCase() === targetArea);
  }
  if (filters.category && filters.category.toLowerCase() !== 'all') {
    const cat = filters.category.trim().toLowerCase();
    list = list.filter((d) => d.category.toLowerCase() === cat || d.cuisineRegion.toLowerCase() === cat);
  }
  if (filters.diet && filters.diet.toLowerCase() !== 'all' && filters.diet.toLowerCase() !== 'any') {
    const diet = filters.diet.trim().toLowerCase().replace('_', '-');
    if (diet === 'pure-veg' || diet === 'veg') {
      list = list.filter((d) => d.diet === 'veg' || d.diet === 'vegan');
    } else if (diet === 'vegan') {
      list = list.filter((d) => d.diet === 'vegan');
    } else if (diet === 'egg') {
      list = list.filter((d) => d.diet === 'egg' || d.diet === 'veg' || d.diet === 'vegan');
    } else if (diet === 'non-veg') {
      list = list.filter((d) => d.diet === 'non-veg');
    }
  }
  if (typeof filters.minPrice === 'number' && Number.isFinite(filters.minPrice)) {
    list = list.filter((d) => d.price >= filters.minPrice!);
  }
  if (typeof filters.maxPrice === 'number' && Number.isFinite(filters.maxPrice)) {
    list = list.filter((d) => d.price <= filters.maxPrice!);
  }
  if (typeof filters.minRating === 'number' && Number.isFinite(filters.minRating)) {
    list = list.filter((d) => d.rating >= filters.minRating!);
  }
  if (filters.fastDelivery) {
    list = list.filter((d) => d.prepMinutes <= 16);
  }
  if (filters.offersOnly) {
    list = list.filter((d) => d.hasOffer);
  }
  if (filters.spice === 'mild') {
    list = list.filter((d) => d.vec.spice <= 3.8);
  } else if (filters.spice === 'medium') {
    list = list.filter((d) => d.vec.spice > 3.8 && d.vec.spice <= 6.5);
  } else if (filters.spice === 'bold') {
    list = list.filter((d) => d.vec.spice > 6.5);
  }
  if (filters.search) {
    const q = filters.search.trim().toLowerCase();
    list = list.filter((d) =>
      `${d.name} ${d.restaurant} ${d.cuisineRegion} ${d.category} ${d.description} ${d.ingredients.join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }

  switch (filters.sort) {
    case 'rating':
      list.sort((a, b) => b.rating - a.rating || a.price - b.price);
      break;
    case 'price_asc':
      list.sort((a, b) => a.price - b.price);
      break;
    case 'price_desc':
      list.sort((a, b) => b.price - a.price);
      break;
    case 'delivery_time':
      list.sort((a, b) => a.prepMinutes - b.prepMinutes || b.rating - a.rating);
      break;
    default:
      list.sort((a, b) => b.rating - a.rating || b.communityPositiveCount - a.communityPositiveCount);
      break;
  }

  return list;
}

// --- Users ---
interface RawUserRow {
  uid: string;
  email: string;
  display_name: string;
  photo_url: string | null;
  auth_provider: 'google' | 'email_otp';
  default_area: string;
  saved_addresses_json: string;
  created_at: string;
}

function mapUserRow(row: RawUserRow): SwiggyUser {
  return {
    uid: row.uid,
    email: row.email,
    displayName: row.display_name,
    photoUrl: row.photo_url,
    authProvider: row.auth_provider,
    defaultArea: row.default_area,
    savedAddresses: JSON.parse(row.saved_addresses_json || '[]') as SavedAddress[],
    createdAt: row.created_at,
  };
}

export function upsertUser(input: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  authProvider: 'google' | 'email_otp';
}): SwiggyUser {
  const now = new Date().toISOString();
  const emailLower = input.email.trim().toLowerCase();
  const existingByEmail = db.prepare('SELECT * FROM swiggy_users WHERE email = ?').get(emailLower) as
    | RawUserRow
    | undefined;

  if (existingByEmail) {
    db.prepare(`
      UPDATE swiggy_users
      SET display_name = ?, photo_url = COALESCE(?, photo_url), updated_at = ?
      WHERE email = ?
    `).run(input.displayName, input.photoUrl, now, emailLower);
    const updated = db.prepare('SELECT * FROM swiggy_users WHERE email = ?').get(emailLower) as unknown as RawUserRow;
    return mapUserRow(updated);
  }

  db.prepare(`
    INSERT INTO swiggy_users (uid, email, display_name, photo_url, auth_provider, default_area, saved_addresses_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'All Areas', '[]', ?, ?)
  `).run(input.uid, emailLower, input.displayName, input.photoUrl, input.authProvider, now, now);

  const created = db.prepare('SELECT * FROM swiggy_users WHERE uid = ?').get(input.uid) as unknown as RawUserRow;
  return mapUserRow(created);
}

export function getUserByUid(uid: string): SwiggyUser | null {
  const row = db.prepare('SELECT * FROM swiggy_users WHERE uid = ?').get(uid) as unknown as RawUserRow | undefined;
  return row ? mapUserRow(row) : null;
}

export function updateUserProfile(
  uid: string,
  patch: { defaultArea?: string; displayName?: string; savedAddresses?: SavedAddress[] }
): SwiggyUser | null {
  const current = getUserByUid(uid);
  if (!current) return null;
  const now = new Date().toISOString();
  const nextArea = typeof patch.defaultArea === 'string' ? patch.defaultArea.trim().slice(0, 80) : current.defaultArea;
  const nextName =
    typeof patch.displayName === 'string' && patch.displayName.trim()
      ? patch.displayName.trim().slice(0, 64)
      : current.displayName;
  const nextAddresses = Array.isArray(patch.savedAddresses)
    ? patch.savedAddresses.slice(0, 10)
    : current.savedAddresses;

  db.prepare(`
    UPDATE swiggy_users
    SET display_name = ?, default_area = ?, saved_addresses_json = ?, updated_at = ?
    WHERE uid = ?
  `).run(nextName, nextArea, JSON.stringify(nextAddresses), now, uid);

  return getUserByUid(uid);
}

// --- Email OTPs ---
export function saveEmailOtp(email: string, otpHash: string, expiresAt: number): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO email_otps (email, otp_hash, expires_at, attempts, created_at)
    VALUES (?, ?, ?, 0, ?)
    ON CONFLICT(email) DO UPDATE SET
      otp_hash = excluded.otp_hash,
      expires_at = excluded.expires_at,
      attempts = 0,
      created_at = excluded.created_at
  `).run(email.toLowerCase(), otpHash, expiresAt, now);
}

export function getEmailOtp(email: string): { email: string; otp_hash: string; expires_at: number; attempts: number } | null {
  const row = db.prepare('SELECT * FROM email_otps WHERE email = ?').get(email.toLowerCase()) as
    | { email: string; otp_hash: string; expires_at: number; attempts: number }
    | undefined;
  return row ?? null;
}

export function incrementOtpAttempts(email: string): void {
  db.prepare('UPDATE email_otps SET attempts = attempts + 1 WHERE email = ?').run(email.toLowerCase());
}

export function deleteEmailOtp(email: string): void {
  db.prepare('DELETE FROM email_otps WHERE email = ?').run(email.toLowerCase());
}

// --- Cart ---
export function computeCartSummary(items: CartItem[], couponCode?: string | null): CartSummary {
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  if (subtotal === 0) {
    return { items: [], itemCount: 0, subtotal: 0, deliveryFee: 0, taxes: 0, discount: 0, total: 0 };
  }
  const deliveryFee = subtotal >= 299 ? 0 : 29;
  const taxes = Math.round(subtotal * 0.05);
  let discount = 0;
  const code = String(couponCode || '').trim().toUpperCase();
  if (code === 'SWIGGY20' && subtotal >= 149) {
    discount = Math.min(60, Math.round(subtotal * 0.2));
  } else if (code === 'WELCOME50' && subtotal >= 199) {
    discount = 50;
  }
  const total = Math.max(0, subtotal + deliveryFee + taxes - discount);
  return { items, itemCount, subtotal, deliveryFee, taxes, discount, total };
}

export function getUserCart(userId: string, couponCode?: string | null): CartSummary {
  const rows = db.prepare('SELECT dish_id, quantity FROM carts WHERE user_id = ? ORDER BY updated_at DESC').all(userId) as Array<{
    dish_id: number;
    quantity: number;
  }>;
  const items: CartItem[] = [];
  for (const row of rows) {
    const dish = getDishById(row.dish_id);
    if (dish) {
      items.push({
        dishId: dish.id,
        quantity: row.quantity,
        dish,
        lineTotal: dish.price * row.quantity,
      });
    }
  }
  return computeCartSummary(items, couponCode);
}

export function setCartItem(userId: string, dishId: number, quantity: number): CartSummary {
  const dish = getDishById(dishId);
  if (!dish) throw new Error('DISH_NOT_FOUND');

  if (quantity <= 0) {
    db.prepare('DELETE FROM carts WHERE user_id = ? AND dish_id = ?').run(userId, dishId);
  } else {
    const capped = Math.min(20, Math.floor(quantity));
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO carts (user_id, dish_id, quantity, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, dish_id) DO UPDATE SET
        quantity = excluded.quantity,
        updated_at = excluded.updated_at
    `).run(userId, dishId, capped, now);
  }
  return getUserCart(userId);
}

export function clearUserCart(userId: string): void {
  db.prepare('DELETE FROM carts WHERE user_id = ?').run(userId);
}

// --- Orders ---
export function createOrder(input: {
  userId: string;
  deliveryArea: string;
  deliveryAddress: string;
  couponCode?: string | null;
  paymentMethod?: string;
}): SwiggyOrder {
  const summary = getUserCart(input.userId, input.couponCode);
  if (summary.items.length === 0) {
    throw new Error('EMPTY_CART');
  }

  const orderId = `SWG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const orderItems = summary.items.map((item) => ({
    dishId: item.dishId,
    name: item.dish.name,
    restaurant: item.dish.restaurant,
    price: item.dish.price,
    quantity: item.quantity,
    diet: item.dish.diet,
    imageUrl: item.dish.imageUrl,
  }));

  db.prepare(`
    INSERT INTO orders (id, user_id, items_json, subtotal, delivery_fee, taxes, discount, total, coupon_code, delivery_area, delivery_address, payment_method, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Preparing', ?)
  `).run(
    orderId,
    input.userId,
    JSON.stringify(orderItems),
    summary.subtotal,
    summary.deliveryFee,
    summary.taxes,
    summary.discount,
    summary.total,
    input.couponCode ? input.couponCode.trim().toUpperCase() : null,
    input.deliveryArea.trim() || 'Koramangala',
    input.deliveryAddress.trim() || 'Campus Hostel Gate',
    input.paymentMethod?.trim() || 'UPI / Pay on Delivery',
    now
  );

  clearUserCart(input.userId);

  return {
    id: orderId,
    userId: input.userId,
    items: orderItems,
    subtotal: summary.subtotal,
    deliveryFee: summary.deliveryFee,
    taxes: summary.taxes,
    discount: summary.discount,
    total: summary.total,
    couponCode: input.couponCode ? input.couponCode.trim().toUpperCase() : null,
    deliveryArea: input.deliveryArea.trim() || 'Koramangala',
    deliveryAddress: input.deliveryAddress.trim() || 'Campus Hostel Gate',
    paymentMethod: input.paymentMethod?.trim() || 'UPI / Pay on Delivery',
    status: 'Preparing',
    createdAt: now,
  };
}

export function getUserOrders(userId: string): SwiggyOrder[] {
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(userId) as Array<{
    id: string;
    user_id: string;
    items_json: string;
    subtotal: number;
    delivery_fee: number;
    taxes: number;
    discount: number;
    total: number;
    coupon_code: string | null;
    delivery_area: string;
    delivery_address: string;
    payment_method: string;
    status: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    items: JSON.parse(r.items_json || '[]') as SwiggyOrder['items'],
    subtotal: r.subtotal,
    deliveryFee: r.delivery_fee,
    taxes: r.taxes,
    discount: r.discount,
    total: r.total,
    couponCode: r.coupon_code,
    deliveryArea: r.delivery_area,
    deliveryAddress: r.delivery_address,
    paymentMethod: r.payment_method,
    status: r.status,
    createdAt: r.created_at,
  }));
}

// --- Preferences & Taste Passport ---
export function getUserPreferences(userId: string): UserPreferences {
  const row = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId) as
    | {
        user_id: string;
        spice: number;
        sour: number;
        sweet: number;
        salt: number;
        richness: number;
        texture: number;
        familiar_ingredients_json: string;
        saved_dish_ids_json: string;
        dismissed_dish_ids_json: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    return {
      userId,
      vec: { ...DEFAULT_VECTOR },
      familiarIngredients: [],
      savedDishIds: [],
      dismissedDishIds: [],
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    userId: row.user_id,
    vec: {
      spice: clampAxis(row.spice),
      sour: clampAxis(row.sour),
      sweet: clampAxis(row.sweet),
      salt: clampAxis(row.salt),
      richness: clampAxis(row.richness),
      texture: clampAxis(row.texture),
    },
    familiarIngredients: JSON.parse(row.familiar_ingredients_json || '[]') as string[],
    savedDishIds: JSON.parse(row.saved_dish_ids_json || '[]') as number[],
    dismissedDishIds: JSON.parse(row.dismissed_dish_ids_json || '[]') as number[],
    updatedAt: row.updated_at,
  };
}

export function saveUserPreferences(
  userId: string,
  patch: Partial<Pick<UserPreferences, 'vec' | 'familiarIngredients' | 'savedDishIds' | 'dismissedDishIds'>>
): UserPreferences {
  const current = getUserPreferences(userId);
  const vec: TasteVector = patch.vec
    ? {
        spice: clampAxis(patch.vec.spice),
        sour: clampAxis(patch.vec.sour),
        sweet: clampAxis(patch.vec.sweet),
        salt: clampAxis(patch.vec.salt),
        richness: clampAxis(patch.vec.richness),
        texture: clampAxis(patch.vec.texture),
      }
    : current.vec;
  const familiar = patch.familiarIngredients ?? current.familiarIngredients;
  const saved = patch.savedDishIds ?? current.savedDishIds;
  const dismissed = patch.dismissedDishIds ?? current.dismissedDishIds;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO user_preferences (user_id, spice, sour, sweet, salt, richness, texture, familiar_ingredients_json, saved_dish_ids_json, dismissed_dish_ids_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      spice = excluded.spice,
      sour = excluded.sour,
      sweet = excluded.sweet,
      salt = excluded.salt,
      richness = excluded.richness,
      texture = excluded.texture,
      familiar_ingredients_json = excluded.familiar_ingredients_json,
      saved_dish_ids_json = excluded.saved_dish_ids_json,
      dismissed_dish_ids_json = excluded.dismissed_dish_ids_json,
      updated_at = excluded.updated_at
  `).run(
    userId,
    vec.spice,
    vec.sour,
    vec.sweet,
    vec.salt,
    vec.richness,
    vec.texture,
    JSON.stringify(familiar.slice(0, 24)),
    JSON.stringify(Array.from(new Set(saved)).slice(0, 100)),
    JSON.stringify(Array.from(new Set(dismissed)).slice(0, 100)),
    now
  );

  return getUserPreferences(userId);
}

export function applyTasteFeedback(
  userId: string,
  dishId: number,
  signal: FeedbackSignal
): UserPreferences {
  const dish = getDishById(dishId);
  if (!dish) throw new Error('DISH_NOT_FOUND');

  const prefs = getUserPreferences(userId);
  const nextVec = { ...prefs.vec };
  let dismissed = [...prefs.dismissedDishIds];
  let familiar = [...prefs.familiarIngredients];

  switch (signal) {
    case 'matches':
      for (const axis of AXES) {
        nextVec[axis] = clampAxis(nextVec[axis] + (dish.vec[axis] - nextVec[axis]) * 0.22);
      }
      dismissed = dismissed.filter((id) => id !== dish.id);
      for (const ing of dish.ingredients.slice(0, 3)) {
        if (!familiar.includes(ing.toLowerCase())) familiar.push(ing.toLowerCase());
      }
      break;
    case 'too_spicy':
      nextVec.spice = clampAxis(nextVec.spice - Math.max(0.8, (nextVec.spice - dish.vec.spice + 2) * 0.25));
      break;
    case 'too_oily':
      nextVec.richness = clampAxis(nextVec.richness - Math.max(0.8, (nextVec.richness - dish.vec.richness + 2) * 0.25));
      break;
    case 'not_familiar':
      for (const axis of AXES) {
        nextVec[axis] = clampAxis(nextVec[axis] - (dish.vec[axis] - nextVec[axis]) * 0.08);
      }
      break;
    case 'not_for_me':
      if (!dismissed.includes(dish.id)) dismissed.push(dish.id);
      for (const axis of AXES) {
        nextVec[axis] = clampAxis(nextVec[axis] - (dish.vec[axis] - nextVec[axis]) * 0.14);
      }
      break;
  }

  return saveUserPreferences(userId, {
    vec: nextVec,
    familiarIngredients: familiar.slice(-24),
    dismissedDishIds: dismissed,
  });
}

export function rankDishesForTaste(
  dishes: SwiggyDish[],
  prefs: UserPreferences,
  familiarQuery?: string
): RecommendedDish[] {
  const weights: Record<SensoryAxis, number> = {
    spice: 1.35,
    sour: 0.9,
    sweet: 0.85,
    salt: 0.85,
    richness: 1.2,
    texture: 0.95,
  };

  const queryTerms = String(familiarQuery || '')
    .toLowerCase()
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const allTerms = Array.from(new Set([...prefs.familiarIngredients.map((i) => i.toLowerCase()), ...queryTerms]));

  return dishes
    .map((dish) => {
      let sumSq = 0;
      let totalW = 0;
      for (const axis of AXES) {
        const diff = Math.abs(dish.vec[axis] - prefs.vec[axis]) / 9;
        sumSq += weights[axis] * diff * diff;
        totalW += weights[axis];
      }
      const rmse = Math.sqrt(sumSq / totalW);
      const sensoryScore = Math.round(Math.max(15, Math.min(100, (1 - rmse * 1.15) * 100)));

      let familiarityBonus = 60;
      if (allTerms.length > 0) {
        const hay = `${dish.name} ${dish.description} ${dish.ingredients.join(' ')}`.toLowerCase();
        const hits = allTerms.filter((t) => hay.includes(t)).length;
        familiarityBonus = Math.round(Math.min(100, 50 + (hits / Math.min(allTerms.length, 4)) * 50));
      }

      let matchScore = Math.round(sensoryScore * 0.76 + familiarityBonus * 0.16 + dish.rating * 1.8);
      if (prefs.dismissedDishIds.includes(dish.id)) {
        matchScore = Math.max(12, matchScore - 28);
      }
      matchScore = Math.max(10, Math.min(99, matchScore));

      return {
        ...dish,
        matchScore,
        sensoryScore,
        reasonText: null,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore || a.price - b.price);
}
