import { GoogleGenAI } from '@google/genai';
import type { RecommendedDish, UserPreferences } from '../shared/swiggyTypes.ts';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateMatchReasons(params: {
  dishes: RecommendedDish[];
  preferences: UserPreferences;
  area: string;
  budget: number;
  diet: string;
  familiarQuery?: string;
}): Promise<{
  reasons: Record<number, string>;
  status: 'ok' | 'unavailable' | 'error' | 'skipped';
  errorMessage?: string;
}> {
  const top = params.dishes.slice(0, 6);
  if (top.length === 0) return { reasons: {}, status: 'skipped' };

  const ai = getGeminiClient();
  if (!ai) {
    return {
      reasons: {},
      status: 'unavailable',
      errorMessage: 'GEMINI_API_KEY is not configured. Showing TasteFit match percentages.',
    };
  }

  const input = JSON.stringify({
    palate: params.preferences.vec,
    familiar_ingredients: params.preferences.familiarIngredients,
    filters: {
      area: params.area,
      budget_inr: params.budget,
      diet: params.diet,
      note: params.familiarQuery || '',
    },
    database_dishes: top.map((d) => ({
      id: d.id,
      name: d.name,
      restaurant: d.restaurant,
      price: d.price,
      rating: d.rating,
      diet: d.diet,
      ingredients: d.ingredients.slice(0, 5),
      sensory: d.vec,
      matchScore: d.matchScore,
    })),
  });

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      store: false,
      system_instruction:
        'You are writing a concise TasteMap AI match explanation. Write one friendly sentence (max 22 words) citing ONLY exact facts present in database_dishes (restaurant name, price in INR, rating, ingredients, spice/richness scores). Never invent unsupported delivery estimates, discounts, offers, or allergen safety guarantees.',
      input,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reasons: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'integer' },
                  reasonText: { type: 'string' },
                },
                required: ['id', 'reasonText'],
              },
            },
          },
          required: ['reasons'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) return { reasons: {}, status: 'error', errorMessage: 'Gemini returned an empty response.' };
    const parsed = JSON.parse(text) as { reasons?: Array<{ id?: number; reasonText?: string }> };
    const validIds = new Set(top.map((d) => d.id));
    const map: Record<number, string> = {};
    for (const item of parsed.reasons || []) {
      if (typeof item.id === 'number' && validIds.has(item.id) && typeof item.reasonText === 'string' && item.reasonText.trim()) {
        map[item.id] = item.reasonText.trim().slice(0, 220);
      }
    }
    return { reasons: map, status: 'ok' };
  } catch (err) {
    return {
      reasons: {},
      status: 'error',
      errorMessage: err instanceof Error ? `Gemini explanation unavailable: ${err.message}` : 'Gemini API error.',
    };
  }
}
