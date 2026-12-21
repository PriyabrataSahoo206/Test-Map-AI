export type SensoryAxis = 'spice' | 'sour' | 'sweet' | 'salt' | 'richness' | 'texture';

export const SENSORY_AXES: ReadonlyArray<{
  key: SensoryAxis;
  label: string;
  lowLabel: string;
  highLabel: string;
}> = [
  { key: 'spice', label: 'Spice', lowLabel: 'Mild', highLabel: 'Fiery' },
  { key: 'sour', label: 'Sour', lowLabel: 'Gentle', highLabel: 'Tangy' },
  { key: 'sweet', label: 'Sweet', lowLabel: 'Savory', highLabel: 'Sweet' },
  { key: 'salt', label: 'Salt', lowLabel: 'Light', highLabel: 'Bold' },
  { key: 'richness', label: 'Richness', lowLabel: 'Light', highLabel: 'Rich' },
  { key: 'texture', label: 'Texture', lowLabel: 'Soft', highLabel: 'Crispy' },
];

export interface TasteVector {
  spice: number;
  sour: number;
  sweet: number;
  salt: number;
  richness: number;
  texture: number;
}

export type DietType = 'veg' | 'vegan' | 'egg' | 'non-veg';
export type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late_night';
export type FeedbackSignal = 'matches' | 'too_spicy' | 'too_oily' | 'not_familiar' | 'not_for_me';

export interface SwiggyCategory {
  id: string;
  label: string;
  imageUrl: string;
  count: number;
}

export interface SwiggyDish {
  id: number;
  dishKey: string;
  restaurantId: number;
  restaurant: string;
  restaurantAddress: string;
  name: string;
  description: string;
  cuisineRegion: string;
  category: string;
  meal: MealType[];
  diet: DietType;
  isJainFriendly: boolean;
  isGlutenFree: boolean;
  ingredients: string[];
  allergens: string[];
  vec: TasteVector;
  price: number;
  prepMinutes: number;
  deliveryTimeRange: string;
  offerLabel: string;
  hasOffer: boolean;
  area: string;
  available: boolean;
  confidence: 'VERIFIED' | 'ESTIMATED';
  rating: number;
  imageUrl: string;
  communityPositiveCount: number;
  communityTotalCount: number;
}

export interface RecommendedDish extends SwiggyDish {
  matchScore: number;
  sensoryScore: number;
  reasonText: string | null;
}

export interface SavedAddress {
  id: string;
  label: string;
  area: string;
  details: string;
}

export interface SwiggyUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  authProvider: 'google' | 'email_otp';
  defaultArea: string;
  savedAddresses: SavedAddress[];
  createdAt: string;
}

export interface CartItem {
  dishId: number;
  quantity: number;
  dish: SwiggyDish;
  lineTotal: number;
}

export interface CartSummary {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  discount: number;
  total: number;
}

export interface SwiggyOrder {
  id: string;
  userId: string;
  items: Array<{
    dishId: number;
    name: string;
    restaurant: string;
    price: number;
    quantity: number;
    diet: DietType;
    imageUrl: string;
  }>;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  discount: number;
  total: number;
  couponCode: string | null;
  deliveryArea: string;
  deliveryAddress: string;
  paymentMethod: string;
  status: string;
  createdAt: string;
}

export interface UserPreferences {
  userId: string;
  vec: TasteVector;
  familiarIngredients: string[];
  savedDishIds: number[];
  dismissedDishIds: number[];
  updatedAt: string;
}

export interface DishesMeta {
  areas: string[];
  categories: SwiggyCategory[];
  minPrice: number;
  maxPrice: number;
  totalCount: number;
}

export interface RecommendResponse {
  recommendations: RecommendedDish[];
  filteredCount: number;
  totalCatalogCount: number;
  geminiStatus: 'ok' | 'unavailable' | 'error' | 'skipped';
  reasonError?: string;
  model: string;
  preferences: UserPreferences;
}
