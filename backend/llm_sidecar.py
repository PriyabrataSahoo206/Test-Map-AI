"""Guardrailed Gemini LLM Sidecar for TasteMap AI (Module D).

Uses the official google-genai SDK (`from google import genai`) with `gemini-2.5-flash`
and Pydantic `response_schema` structured JSON output. Automatically falls back to
deterministic regex parsing & attribute-traceable templates whenever GEMINI_API_KEY
is absent, USE_LLM=false, or any upstream validation error occurs.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

try:
    from google import genai
    from google.genai import types
    GENAI_AVAILABLE = True
except Exception:
    genai = None  # type: ignore[assignment]
    types = None  # type: ignore[assignment]
    GENAI_AVAILABLE = False


class ParsedCravingIntent(BaseModel):
    max_price: Optional[int] = Field(default=None, ge=40, le=5000)
    max_spice: Optional[float] = Field(default=None, ge=1.0, le=10.0)
    min_sour: Optional[float] = Field(default=None, ge=1.0, le=10.0)
    dietary_label: Optional[str] = Field(default=None)
    meal_type: Optional[str] = Field(default=None)
    keywords: List[str] = Field(default_factory=list)


class ExplanationPayload(BaseModel):
    reasons: List[str] = Field(default_factory=list)


def _llm_enabled() -> bool:
    flag = os.getenv("USE_LLM", "false").strip().lower() in ("true", "1", "yes")
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return flag and bool(key) and GENAI_AVAILABLE


def parse_intent_regex(query: str) -> Dict[str, Any]:
    """Deterministic fallback intent parser for offline or low-confidence cases."""
    text = (query or "").strip()
    lower = text.lower()
    result = ParsedCravingIntent()

    if not lower:
        return {**result.model_dump(), "fallback_used": True, "source": "deterministic_regex"}

    price_match = re.search(r"(?:under|below|max|within|less than|<=?)\s*(?:rs\.?|inr|₹)?\s*(\d{2,4})", lower)
    if price_match:
        val = int(price_match.group(1))
        if 40 <= val <= 5000:
            result.max_price = val
    elif re.search(r"₹\s*(\d{2,4})", lower):
        val = int(re.search(r"₹\s*(\d{2,4})", lower).group(1))  # type: ignore[union-attr]
        if 40 <= val <= 5000:
            result.max_price = val

    if re.search(r"\b(mild|less spicy|not spicy|low spice|gentle)\b", lower):
        result.max_spice = 4.0
    elif re.search(r"\b(medium spice|moderately spicy)\b", lower):
        result.max_spice = 6.0

    if re.search(r"\b(tangy|sour|khatta|lemony|tamarind)\b", lower):
        result.min_sour = 6.0

    if re.search(r"\bnon[\s-]?veg\b", lower):
        result.dietary_label = "non-veg"
    elif re.search(r"\begg(?:etarian)?\b", lower):
        result.dietary_label = "egg"
    elif re.search(r"\bveg(?:etarian)?\b", lower):
        result.dietary_label = "veg"

    if re.search(r"\bbreakfast|tiffin|morning\b", lower):
        result.meal_type = "breakfast"
    elif re.search(r"\blunch|afternoon\b", lower):
        result.meal_type = "lunch"
    elif re.search(r"\bsnack|evening|chai\b", lower):
        result.meal_type = "snack"
    elif re.search(r"\bdinner|night\b", lower):
        result.meal_type = "dinner"

    stopwords = {
        "under", "below", "mild", "tangy", "spicy", "food", "meal", "for", "and",
        "the", "with", "less", "not", "rs", "inr", "veg", "egg", "dinner", "lunch",
        "breakfast", "snack", "something", "want", "craving",
    }
    tokens = [w for w in re.findall(r"[a-z]{3,}", lower) if w not in stopwords]
    result.keywords = tokens[:6]

    return {**result.model_dump(), "fallback_used": True, "source": "deterministic_regex"}


def parse_intent(query: str, force_llm: bool = True) -> Dict[str, Any]:
    """Extract structured meal intent using Gemini structured output with offline fallback."""
    cleaned = (query or "").strip()
    if not cleaned:
        return parse_intent_regex("")

    if not (force_llm and _llm_enabled()):
        return parse_intent_regex(cleaned)

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    try:
        client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
        response = client.models.generate_content(
            model=model_name,
            contents=(
                "Extract structured student meal constraints from the craving query below. "
                "Return null for any field not clearly specified. "
                "dietary_label must be one of: veg, egg, non-veg, or null. "
                "meal_type must be one of: breakfast, lunch, snack, dinner, or null. "
                "max_spice and min_sour must be on a 1-10 scale.\n\n"
                f"Query: {cleaned}"
            ),
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ParsedCravingIntent,
            ),
        )
        parsed = ParsedCravingIntent.model_validate_json(response.text or "{}")
        return {**parsed.model_dump(), "fallback_used": False, "source": "gemini_verified"}
    except Exception:
        return parse_intent_regex(cleaned)


def build_deterministic_explanation(dish: Dict[str, Any], user_palate: Dict[str, float], budget_max: int) -> List[str]:
    """Strictly grounded template explanation referencing only stored catalogue columns."""
    tv = dish["taste_vector"]
    pairs = [
        ("spice", abs(user_palate.get("spice", 5.0) - tv["spice"]), tv["spice"]),
        ("sour", abs(user_palate.get("sour", 5.0) - tv["sour"]), tv["sour"]),
        ("sweet", abs(user_palate.get("sweet", 5.0) - tv["sweet"]), tv["sweet"]),
        ("salt", abs(user_palate.get("salt", 5.0) - tv["salt"]), tv["salt"]),
        ("richness", abs(user_palate.get("richness", 5.0) - tv["richness"]), tv["richness"]),
        ("texture", abs(user_palate.get("texture", 5.0) - tv["texture"]), tv["texture"]),
    ]
    pairs.sort(key=lambda x: x[1])
    score = dish["score_breakdown"]
    headroom = max(0, int(budget_max) - int(dish["price"]))
    return [
        f"Closest palate match on {pairs[0][0]} ({pairs[0][2]:.1f}/10) and {pairs[1][0]} ({pairs[1][2]:.1f}/10) — {round(score['flavour_cosine_sim'] * 100)}% cosine flavour similarity.",
        f"Priced at ₹{dish['price']} (₹{headroom} under ₹{budget_max} ceiling) · {dish['cuisine']} · {dish['confidence_flag'].title()} tag.",
        f"Key ingredients: {', '.join(dish['ingredients'][:4])}.",
    ]


def explain_dish_match(
    dish: Dict[str, Any],
    user_palate: Dict[str, float],
    budget_max: int,
    use_llm: bool = True,
) -> Dict[str, Any]:
    """Guardrailed attribute-traceable explainer sitting strictly outside the ranker."""
    fallback_reasons = build_deterministic_explanation(dish, user_palate, budget_max)
    if not (use_llm and _llm_enabled()):
        return {"reasons": fallback_reasons, "source": "deterministic_template", "fallback_used": True}

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    allowed_facts = {
        "name": dish["name"],
        "restaurant_name": dish["restaurant_name"],
        "price": dish["price"],
        "cuisine": dish["cuisine"],
        "dietary_label": dish["dietary_label"],
        "ingredients": dish["ingredients"],
        "taste_vector": dish["taste_vector"],
        "confidence_flag": dish["confidence_flag"],
        "user_palate": user_palate,
        "budget_max": budget_max,
        "score_breakdown": dish["score_breakdown"],
    }
    forbidden_terms = ("calorie", "kcal", "discount", "coupon", "allergen-free", "safe for allergy", "guaranteed")
    try:
        client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
        response = client.models.generate_content(
            model=model_name,
            contents=(
                "Write 2 to 3 short, friendly one-line sentences explaining why this dish fits the student. "
                "STRICT GUARDRAIL: ONLY cite facts present in the JSON below. "
                "Never invent calories, discounts, reviews, or allergen safety claims.\n\n"
                f"{json.dumps(allowed_facts)}"
            ),
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ExplanationPayload,
            ),
        )
        payload = ExplanationPayload.model_validate_json(response.text or "{}")
        safe_lines = [
            line.strip()
            for line in payload.reasons
            if 8 < len(line.strip()) <= 180
            and not any(term in line.lower() for term in forbidden_terms)
        ][:3]
        if not safe_lines:
            return {"reasons": fallback_reasons, "source": "deterministic_template", "fallback_used": True}
        return {"reasons": safe_lines, "source": "gemini_verified", "fallback_used": False}
    except Exception:
        return {"reasons": fallback_reasons, "source": "deterministic_template", "fallback_used": True}
