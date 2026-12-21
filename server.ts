import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  applyTasteFeedback,
  createOrder,
  getAllDishes,
  getCategoriesWithCounts,
  getUserCart,
  getUserOrders,
  getUserPreferences,
  queryDishes,
  rankDishesForTaste,
  saveUserPreferences,
  setCartItem,
  updateUserProfile,
  upsertUser,
} from './src/server/swiggyDb.ts';
import {
  optionalAuth,
  requireAuth,
  sendEmailOtpCode,
  signSessionToken,
  SmtpDeliveryError,
  verifyEmailOtpCode,
  verifyGoogleFirebaseToken,
  type AuthedRequest,
} from './src/server/swiggyAuth.ts';
import { GEMINI_MODEL, generateMatchReasons } from './src/server/swiggyGemini.ts';
import { validateRecommendInputs } from './src/shared/tastemapValidation.ts';
import type { RecommendResponse } from './src/shared/swiggyTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === String(host).split(',')[0].trim()) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      }
    } catch {
      // Ignore malformed Origin
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(
  '/api',
  rateLimit({
    windowMs: 60_000,
    limit: 160,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  })
);

const authLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Wait a minute and retry.' },
});

const recommendLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Recommendation limit reached. Try again shortly.' },
});

// --- Health & Catalog ---
app.get('/api/health', (_req: Request, res: Response) => {
  const dishes = getAllDishes();
  res.json({
    status: 'ok',
    dishCount: dishes.length,
    categories: getCategoriesWithCounts().length,
    model: GEMINI_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    smtpConfigured: Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_PASS?.trim()),
  });
});

app.get('/api/categories', (_req: Request, res: Response) => {
  res.json({ categories: getCategoriesWithCounts() });
});

app.get('/api/dishes', (req: Request, res: Response) => {
  const all = getAllDishes();
  const areas = Array.from(new Set(all.map((d) => d.area))).sort();
  const prices = all.map((d) => d.price);

  const spiceRaw = typeof req.query.spice === 'string' ? req.query.spice.toLowerCase() : 'all';
  const spice: 'all' | 'mild' | 'medium' | 'bold' =
    spiceRaw === 'mild' || spiceRaw === 'medium' || spiceRaw === 'bold' ? spiceRaw : 'all';

  const dishes = queryDishes({
    area: typeof req.query.area === 'string' ? req.query.area : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    diet: typeof req.query.diet === 'string' ? req.query.diet : undefined,
    minPrice: typeof req.query.minPrice === 'string' ? Number(req.query.minPrice) : undefined,
    maxPrice: typeof req.query.maxPrice === 'string' ? Number(req.query.maxPrice) : undefined,
    minRating: typeof req.query.minRating === 'string' ? Number(req.query.minRating) : undefined,
    fastDelivery: req.query.fastDelivery === 'true',
    offersOnly: req.query.offers === 'true',
    spice,
    sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });

  res.json({
    dishes,
    meta: {
      areas,
      categories: getCategoriesWithCounts(),
      minPrice: prices.length ? Math.min(...prices) : 0,
      maxPrice: prices.length ? Math.max(...prices) : 0,
      totalCount: all.length,
    },
  });
});

// --- Auth: Google Firebase + Email OTP ---
app.post('/api/auth/google', authLimiter, async (req: Request, res: Response) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  if (!idToken) {
    res.status(400).json({ error: 'Missing Google sign-in token.' });
    return;
  }
  try {
    const identity = await verifyGoogleFirebaseToken(idToken);
    const user = upsertUser({
      ...identity,
      authProvider: 'google',
    });
    const token = signSessionToken(user);
    res.json({ token, user });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unable to verify Google account.',
    });
  }
});

app.post('/api/auth/send-otp', authLimiter, async (req: Request, res: Response) => {
  const parsed = z.object({ email: z.string().email().max(120) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  try {
    const result = await sendEmailOtpCode(parsed.data.email);
    res.json(result);
  } catch (err) {
    if (err instanceof SmtpDeliveryError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Could not send verification code.',
    });
  }
});

app.post('/api/auth/verify-otp', authLimiter, (req: Request, res: Response) => {
  const parsed = z
    .object({
      email: z.string().email().max(120),
      otp: z.string().regex(/^\d{6}$/),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter the 6-digit verification code.' });
    return;
  }
  try {
    const { user, token } = verifyEmailOtpCode(parsed.data.email, parsed.data.otp);
    res.json({ user, token });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Verification failed.',
    });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.authUser });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z
    .object({
      displayName: z.string().max(64).optional(),
      defaultArea: z.string().max(80).optional(),
      savedAddresses: z
        .array(
          z.object({
            id: z.string().max(40),
            label: z.string().max(40),
            area: z.string().max(60),
            details: z.string().max(200),
          })
        )
        .max(10)
        .optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update.' });
    return;
  }
  const updated = updateUserProfile(req.authUser!.uid, parsed.data);
  res.json({ user: updated });
});

// --- Cart ---
app.get('/api/cart', requireAuth, (req: AuthedRequest, res: Response) => {
  const coupon = typeof req.query.coupon === 'string' ? req.query.coupon : undefined;
  res.json({ cart: getUserCart(req.authUser!.uid, coupon) });
});

app.post('/api/cart', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z
    .object({
      dishId: z.number().int().positive(),
      quantity: z.number().int().min(0).max(20),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item update.' });
    return;
  }
  try {
    const cart = setCartItem(req.authUser!.uid, parsed.data.dishId, parsed.data.quantity);
    res.json({ cart });
  } catch {
    res.status(404).json({ error: 'Dish not found.' });
  }
});

app.post('/api/cart/sync', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z
    .object({
      items: z.array(
        z.object({
          dishId: z.number().int().positive(),
          quantity: z.number().int().min(1).max(20),
        })
      ).max(30),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart sync payload.' });
    return;
  }
  for (const item of parsed.data.items) {
    try {
      setCartItem(req.authUser!.uid, item.dishId, item.quantity);
    } catch {
      // Skip missing dish IDs
    }
  }
  res.json({ cart: getUserCart(req.authUser!.uid) });
});

// --- Orders ---
app.get('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ orders: getUserOrders(req.authUser!.uid) });
});

app.post('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z
    .object({
      deliveryArea: z.string().min(1).max(80),
      deliveryAddress: z.string().min(3).max(200),
      couponCode: z.string().max(24).optional().nullable(),
      paymentMethod: z.string().max(60).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid delivery area and address.' });
    return;
  }
  try {
    const order = createOrder({
      userId: req.authUser!.uid,
      deliveryArea: parsed.data.deliveryArea,
      deliveryAddress: parsed.data.deliveryAddress,
      couponCode: parsed.data.couponCode,
      paymentMethod: parsed.data.paymentMethod,
    });
    res.status(201).json({ order });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMPTY_CART') {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }
    res.status(500).json({ error: 'Unable to place order.' });
  }
});

// --- Taste Preferences & Gemini Recommendations ---
app.get('/api/preferences', optionalAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authUser?.uid || 'guest_default';
  res.json({ preferences: getUserPreferences(userId) });
});

app.put('/api/preferences', optionalAuth, (req: AuthedRequest, res: Response) => {
  const axis = z.number().min(1).max(10);
  const parsed = z
    .object({
      vec: z
        .object({
          spice: axis,
          sour: axis,
          sweet: axis,
          salt: axis,
          richness: axis,
          texture: axis,
        })
        .optional(),
      familiarIngredients: z.array(z.string().max(40)).max(24).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid taste preferences.' });
    return;
  }
  const userId = req.authUser?.uid || 'guest_default';
  res.json({ preferences: saveUserPreferences(userId, parsed.data) });
});

app.post('/api/feedback', optionalAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z
    .object({
      dishId: z.number().int().positive(),
      signal: z.enum(['matches', 'too_spicy', 'too_oily', 'not_familiar', 'not_for_me']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid feedback payload.' });
    return;
  }
  const userId = req.authUser?.uid || 'guest_default';
  try {
    const preferences = applyTasteFeedback(userId, parsed.data.dishId, parsed.data.signal);
    res.json({ preferences });
  } catch {
    res.status(404).json({ error: 'Dish not found.' });
  }
});

app.post('/api/recommend', recommendLimiter, optionalAuth, async (req: AuthedRequest, res: Response) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const area = typeof body.area === 'string' && body.area.trim() ? body.area.trim() : 'All Areas';
  const budgetRaw = body.budget ?? 300;
  const meal = typeof body.meal === 'string' && body.meal.trim() ? body.meal.trim() : 'all';
  const diet = typeof body.diet === 'string' && body.diet.trim() ? body.diet.trim() : 'any';
  const familiarQuery = typeof body.familiarQuery === 'string' ? body.familiarQuery.trim() : '';

  const validation = validateRecommendInputs({
    area,
    budget: typeof budgetRaw === 'number' || typeof budgetRaw === 'string' ? budgetRaw : '',
    meal,
    diet,
    familiarQuery,
  });
  if (!validation.valid) {
    res.status(422).json({
      error: 'Please enter valid preferences (placeholder inputs are blocked).',
      fieldErrors: validation.errors,
    });
    return;
  }

  const budget = Number(budgetRaw);
  const allDishes = getAllDishes();
  let filtered = queryDishes({
    area,
    diet: diet === 'any' ? undefined : diet,
    maxPrice: budget,
  });
  if (meal !== 'all') {
    filtered = filtered.filter((d) => d.meal.some((m) => m === meal));
  }

  const userId = req.authUser?.uid || 'guest_default';
  const preferences = getUserPreferences(userId);
  const ranked = rankDishesForTaste(filtered, preferences, familiarQuery);

  const aiResult = await generateMatchReasons({
    dishes: ranked,
    preferences,
    area,
    budget,
    diet,
    familiarQuery,
  });

  const enriched = ranked.map((d) => ({
    ...d,
    reasonText: aiResult.reasons[d.id] ?? null,
  }));

  const payload: RecommendResponse = {
    recommendations: enriched,
    filteredCount: enriched.length,
    totalCatalogCount: allDishes.length,
    geminiStatus: aiResult.status,
    reasonError: aiResult.errorMessage,
    model: GEMINI_MODEL,
    preferences,
  };
  res.json(payload);
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Swiggy TasteMap server running on http://localhost:${PORT} (${getAllDishes().length} real dishes)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
