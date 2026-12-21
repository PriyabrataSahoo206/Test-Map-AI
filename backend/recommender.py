"""5-stage TasteFit recommendation pipeline using scikit-learn cosine_similarity."""
from __future__ import annotations

import re
from typing import Any

import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from llm_sidecar import parse_intent_with_llm, polish_explanations_with_llm
from models import Dish, FeedbackLog, SavedDish, TasteProfile, utc_now

VECTOR_KEYS = ("spice", "sourness", "sweetness", "saltiness", "richness", "texture")
DEFAULT_VECTOR: dict[str, float] = {
    "spice": 0.45,
    "sourness": 0.35,
    "sweetness": 0.25,
    "saltiness": 0.55,
    "richness": 0.45,
    "texture": 0.50,
}


def get_or_create_profile(db: Session, user_id: int) -> TasteProfile:
    profile = db.get(TasteProfile, user_id)
    if profile is None:
        profile = TasteProfile(
            user_id=user_id,
            taste_vector=dict(DEFAULT_VECTOR),
            preferred_ingredients=[],
            excluded_ingredients=[],
            allergens_to_avoid=[],
            dietary_restrictions=[],
            default_budget=200,
            home_region=None,
            preferred_areas=[],
            updated_at=utc_now(),
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def parse_intent_deterministic(raw_query: str, known_areas: list[str]) -> dict[str, Any]:
    q = raw_query.strip()
    if not q:
        return {
            "source": "deterministic",
            "rawQuery": "",
            "extractedBudgetCeiling": None,
            "extractedArea": None,
            "extractedMealType": None,
            "extractedDietaryOverride": None,
            "extractedFlavorHints": {},
            "notes": "Using explicit form filters.",
        }

    lower = q.lower()
    budget_ceiling: int | None = None
    match = re.search(
        r"(?:under|below|max|within|<=?|less than|budget)\s*(?:rs\.?|inr|₹)?\s*(\d{2,4})",
        lower,
    )
    if not match:
        match = re.search(r"₹\s*(\d{2,4})", lower)
    if match:
        val = int(match.group(1))
        if 40 <= val <= 5000:
            budget_ceiling = val

    extracted_area = None
    for area in known_areas:
        first_word = area.lower().split()[0]
        if area.lower() in lower or (len(first_word) >= 3 and first_word in lower):
            extracted_area = area
            break

    meal_type = None
    if re.search(r"\b(breakfast|morning|tiffin)\b", lower):
        meal_type = "breakfast"
    elif re.search(r"\b(lunch|afternoon)\b", lower):
        meal_type = "lunch"
    elif re.search(r"\b(late[\s-]?night|midnight|night)\b", lower):
        meal_type = "late_night"
    elif re.search(r"\b(snack|evening|chai)\b", lower):
        meal_type = "snack"
    elif re.search(r"\bdinner\b", lower):
        meal_type = "dinner"

    dietary_override = None
    if re.search(r"\bjain\b", lower):
        dietary_override = "jain"
    elif re.search(r"\bvegan\b", lower):
        dietary_override = "vegan"
    elif re.search(r"\bgluten[\s-]?free\b", lower):
        dietary_override = "gluten_free"
    elif re.search(r"\begg(?:etarian)?\b", lower):
        dietary_override = "eggetarian"
    elif re.search(r"\bveg(?:etarian)?\b", lower) and not re.search(r"\bnon[\s-]?veg\b", lower):
        dietary_override = "veg"

    hints: dict[str, float] = {}
    if re.search(r"\b(mild|less spicy|not spicy|subtle|low spice)\b", lower):
        hints["spice"] = 0.20
    elif re.search(r"\b(spicy|fiery|hot|teekha|jhal)\b", lower):
        hints["spice"] = 0.85
    if re.search(r"\b(tangy|sour|khatta|lemony|tamarind)\b", lower):
        hints["sourness"] = 0.78
    if re.search(r"\b(sweet|meetha|jaggery)\b", lower):
        hints["sweetness"] = 0.72
    if re.search(r"\b(salty|savory|chatpata)\b", lower):
        hints["saltiness"] = 0.75
    if re.search(r"\b(light|healthy|boiled|steamed|not oily|low oil)\b", lower):
        hints["richness"] = 0.20
    elif re.search(r"\b(rich|creamy|buttery|heavy|ghee)\b", lower):
        hints["richness"] = 0.84
    if re.search(r"\b(crispy|crunchy|crisp)\b", lower):
        hints["texture"] = 0.85
    elif re.search(r"\b(soft|comfort|soupy|brothy|khichdi|curd rice)\b", lower):
        hints["texture"] = 0.28

    parts = []
    if budget_ceiling is not None:
        parts.append(f"budget <= ₹{budget_ceiling}")
    if extracted_area:
        parts.append(f"area: {extracted_area}")
    if meal_type:
        parts.append(f"meal: {meal_type}")
    if dietary_override:
        parts.append(f"diet: {dietary_override}")
    if hints:
        parts.append(f"flavor targets: {', '.join(hints.keys())}")

    return {
        "source": "deterministic",
        "rawQuery": q,
        "extractedBudgetCeiling": budget_ceiling,
        "extractedArea": extracted_area,
        "extractedMealType": meal_type,
        "extractedDietaryOverride": dietary_override,
        "extractedFlavorHints": hints,
        "notes": (
            f"Deterministic parser extracted {' · '.join(parts)}."
            if parts
            else "No structured filter overrides detected in text; using explicit form filters."
        ),
    }


def _satisfies_diet(dish: Dish, rule: str) -> bool:
    if rule == "vegan":
        return dish.dietary_type == "vegan"
    if rule == "veg":
        return dish.dietary_type in ("veg", "vegan")
    if rule == "eggetarian":
        return dish.dietary_type in ("veg", "vegan", "egg")
    if rule == "jain":
        return bool(dish.is_jain_friendly and dish.dietary_type in ("veg", "vegan"))
    if rule == "gluten_free":
        return bool(dish.is_gluten_free)
    return True


def _cosine_score_matrix(user_vec: dict[str, float], dishes: list[Dish]) -> np.ndarray:
    u_arr = np.array([[float(user_vec.get(k, 0.5)) for k in VECTOR_KEYS]], dtype=np.float64)
    d_arr = np.array(
        [[float(d.taste_vector.get(k, 0.5)) for k in VECTOR_KEYS] for d in dishes],
        dtype=np.float64,
    )
    sims = cosine_similarity(u_arr, d_arr)[0]
    return np.clip(sims, 0.0, 1.0)


def _deterministic_reasons(
    dish: Dish,
    profile: TasteProfile,
    effective_vec: dict[str, float],
    cos_sim: float,
    budget_ceiling: int,
) -> list[str]:
    labels = {
        "spice": "spice",
        "sourness": "tanginess",
        "sweetness": "sweetness",
        "saltiness": "saltiness",
        "richness": "richness",
        "texture": "texture",
    }
    diffs = sorted(
        VECTOR_KEYS,
        key=lambda k: abs(effective_vec[k] - float(dish.taste_vector.get(k, 0.5))),
    )
    k1, k2 = diffs[0], diffs[1]
    reasons = [
        (
            f"Aligned {labels[k1]} ({float(dish.taste_vector.get(k1, 0.5)):.2f} vs {effective_vec[k1]:.2f}) "
            f"and {labels[k2]} ({float(dish.taste_vector.get(k2, 0.5)):.2f}) — {round(cos_sim * 100)}% cosine flavour match."
        )
    ]

    pref_set = {p.lower().strip() for p in (profile.preferred_ingredients or [])}
    matched = [ing for ing in (dish.ingredients or []) if ing.lower().strip() in pref_set]
    if matched:
        reasons.append(f"Contains preferred ingredient(s): {', '.join(matched[:3])}.")
    elif profile.home_region and profile.home_region.lower() in dish.cuisine_region.lower():
        reasons.append(f"Matches your home region ({profile.home_region}) via {dish.cuisine_region} cuisine.")

    headroom = budget_ceiling - dish.price
    if headroom >= 0:
        reasons.append(f"Within budget at ₹{dish.price} (₹{headroom} below ₹{budget_ceiling}) · {dish.prep_minutes} min prep.")

    if dish.community_total_count > 0:
        pct = round((dish.community_positive_count / dish.community_total_count) * 100)
        reasons.append(
            f"Community rating: {pct}% positive ({dish.community_positive_count}/{dish.community_total_count} student logs)."
        )
    return reasons[:4]


def run_recommendation_pipeline(
    db: Session,
    user_id: int,
    *,
    area: str = "",
    budget_ceiling: int | None = None,
    meal_type: str = "",
    dietary_override: str = "",
    query: str = "",
    limit: int = 5,
) -> dict[str, Any]:
    profile = get_or_create_profile(db, user_id)
    known_areas = sorted({a for (a,) in db.execute(select(Dish.area).distinct()).all()})

    # Stage 1: Intent Parsing
    llm_intent = parse_intent_with_llm(query, known_areas)
    intent = llm_intent if llm_intent is not None else parse_intent_deterministic(query, known_areas)

    eff_area = area.strip() or (intent["extractedArea"] or "")
    eff_budget = budget_ceiling if budget_ceiling is not None else (intent["extractedBudgetCeiling"] or profile.default_budget)
    eff_meal = meal_type.strip() or (intent["extractedMealType"] or "")
    eff_diet = dietary_override.strip() or (intent["extractedDietaryOverride"] or "")

    eff_vec = {k: float(profile.taste_vector.get(k, DEFAULT_VECTOR[k])) for k in VECTOR_KEYS}
    for k, v in intent["extractedFlavorHints"].items():
        if k in eff_vec:
            eff_vec[k] = round(0.45 * eff_vec[k] + 0.55 * float(v), 3)

    saved_ids = set(
        db.scalars(select(SavedDish.dish_id).where(SavedDish.user_id == user_id)).all()
    )
    fb_rows = db.execute(
        select(FeedbackLog.dish_id, FeedbackLog.action).where(FeedbackLog.user_id == user_id)
    ).all()
    penalties: dict[int, float] = {}
    for dish_id, action in fb_rows:
        cur = penalties.get(dish_id, 0.0)
        if action == "not_for_me":
            penalties[dish_id] = cur - 0.18
        elif action == "not_familiar":
            penalties[dish_id] = cur - 0.08
        elif action in ("too_spicy", "too_oily"):
            penalties[dish_id] = cur - 0.07
        elif action in ("matches", "save"):
            penalties[dish_id] = cur + 0.04

    all_dishes = list(
        db.scalars(select(Dish).options(joinedload(Dish.restaurant)).order_by(Dish.id.asc())).all()
    )

    # Stage 2: Deterministic Boolean Hard Filters (Pre-Ranking)
    excluded = {
        "area": 0,
        "availability": 0,
        "dietary": 0,
        "excludedIngredientsOrAllergens": 0,
        "budget": 0,
        "mealType": 0,
    }
    diet_rules = list(dict.fromkeys([*(profile.dietary_restrictions or []), *([eff_diet] if eff_diet else [])]))
    excluded_ings = {s.lower().strip() for s in (profile.excluded_ingredients or [])}
    avoid_allergens = {s.lower().strip() for s in (profile.allergens_to_avoid or [])}

    eligible: list[Dish] = []
    for d in all_dishes:
        if not d.is_available:
            excluded["availability"] += 1
            continue
        if eff_area and d.area.lower() != eff_area.lower():
            excluded["area"] += 1
            continue
        if d.price > eff_budget:
            excluded["budget"] += 1
            continue
        if eff_meal and eff_meal not in (d.meal_types or []):
            excluded["mealType"] += 1
            continue
        if any(not _satisfies_diet(d, r) for r in diet_rules):
            excluded["dietary"] += 1
            continue
        if any(i.lower().strip() in excluded_ings for i in (d.ingredients or [])) or any(
            a.lower().strip() in avoid_allergens for a in (d.allergens or [])
        ):
            excluded["excludedIngredientsOrAllergens"] += 1
            continue
        eligible.append(d)

    # Stage 3: scikit-learn TasteFit Ranker
    recommendations: list[dict[str, Any]] = []
    llm_used = llm_intent is not None
    if eligible:
        cos_scores = _cosine_score_matrix(eff_vec, eligible)
        pref_ings = {s.lower().strip() for s in (profile.preferred_ingredients or [])}
        pref_areas = {s.lower().strip() for s in (profile.preferred_areas or [])}

        scored: list[tuple[float, Dish, dict[str, float]]] = []
        for idx, d in enumerate(eligible):
            flavour_sim = round(float(cos_scores[idx]), 3)
            matches = sum(1 for i in (d.ingredients or []) if i.lower().strip() in pref_ings)
            ing_ratio = min(1.0, matches / min(3, len(pref_ings))) if pref_ings else 0.45
            region_bonus = 0.35 if (profile.home_region and profile.home_region.lower() in d.cuisine_region.lower()) else 0.0
            familiarity = round(min(1.0, ing_ratio * 0.65 + region_bonus + 0.15), 3)

            dietary_fit = 1.0 if diet_rules else (0.95 if d.dietary_type in ("veg", "vegan") else 0.90)
            price_ratio = d.price / eff_budget if eff_budget > 0 else 0.5
            budget_fit = 1.0 if price_ratio <= 0.75 else round(max(0.35, 1.0 - (price_ratio - 0.75) * 1.4), 3)

            meal_fit = 0.50 if (eff_meal and eff_meal in (d.meal_types or [])) else 0.35
            area_fit = 0.35 if (eff_area and d.area.lower() == eff_area.lower()) else (0.35 if d.area.lower() in pref_areas else 0.20)
            prep_fit = 0.15 if d.prep_minutes <= 15 else (0.10 if d.prep_minutes <= 22 else 0.05)
            context_fit = round(min(1.0, meal_fit + area_fit + prep_fit), 3)

            community = round((d.community_positive_count + 1) / (d.community_total_count + 2), 3)

            base_fit = (
                0.35 * flavour_sim
                + 0.20 * familiarity
                + 0.15 * dietary_fit
                + 0.15 * budget_fit
                + 0.10 * context_fit
                + 0.05 * community
            )
            final_fit = round(min(1.0, max(0.0, base_fit + penalties.get(d.id, 0.0))), 3)

            breakdown = {
                "flavourCosineSim": flavour_sim,
                "ingredientFamiliarity": familiarity,
                "dietaryFit": dietary_fit,
                "budgetFit": budget_fit,
                "contextFit": context_fit,
                "communityFeedback": community,
                "finalTasteFit": final_fit,
            }
            scored.append((final_fit, d, breakdown))

        scored.sort(key=lambda row: (-row[0], row[1].price))

        # Stage 4: Attribute-Traceable Explainer
        for rank, (_, d, breakdown) in enumerate(scored[:limit], start=1):
            det_reasons = _deterministic_reasons(d, profile, eff_vec, breakdown["flavourCosineSim"], eff_budget)
            facts = {
                "dishName": d.name,
                "restaurantName": d.restaurant.name if d.restaurant else "",
                "cuisineRegion": d.cuisine_region,
                "price": d.price,
                "ingredients": d.ingredients,
                "allergens": d.allergens,
                "dataConfidence": d.data_confidence,
            }
            reasons, exp_source = polish_explanations_with_llm(facts, det_reasons)
            if exp_source == "llm_verified":
                llm_used = True

            payload = d.to_dict()
            payload.update(
                {
                    "rank": rank,
                    "score": breakdown,
                    "whyMatch": reasons,
                    "explanationSource": exp_source,
                    "confidenceNotice": (
                        "Verified kitchen taste vector and ingredient list."
                        if d.data_confidence == "verified"
                        else "Estimated taste vector — confirm spice or oil preference directly with the restaurant."
                    ),
                    "allergenNotice": (
                        f"Contains: {', '.join(d.allergens)}. Verify cross-contact if sensitive."
                        if d.allergens
                        else "No major declared allergens on file. Confirm preparation line before ordering."
                    ),
                    "isSaved": d.id in saved_ids,
                }
            )
            recommendations.append(payload)

    empty_reason = None
    if not recommendations:
        empty_reason = (
            "Dish catalog is empty. Run `python seed.py` to populate 45 Indian student dishes."
            if not all_dishes
            else "No dishes passed all deterministic hard filters. Try raising your budget ceiling or clearing dietary overrides."
        )

    return {
        "recommendations": recommendations,
        "totalCatalogDishes": len(all_dishes),
        "eligibleAfterHardFilters": len(eligible),
        "excludedCounts": excluded,
        "appliedFilters": {
            "area": eff_area,
            "budgetCeiling": eff_budget,
            "mealType": eff_meal,
            "dietaryOverride": eff_diet,
            "query": query.strip(),
        },
        "intent": intent,
        "userTasteVector": eff_vec,
        "llmSidecarUsed": llm_used,
        "emptyReason": empty_reason,
    }


def apply_feedback_update(
    db: Session, user_id: int, dish_id: int, action: str, note: str | None = None
) -> dict[str, Any]:
    dish = db.get(Dish, dish_id)
    if dish is None:
        raise LookupError("Dish not found in catalog.")

    profile = get_or_create_profile(db, user_id)
    next_vec = {k: float(profile.taste_vector.get(k, DEFAULT_VECTOR[k])) for k in VECTOR_KEYS}
    deltas: dict[str, float] = {}

    def apply_delta(axis: str, raw_delta: float) -> None:
        clamped = round(min(1.0, max(0.05, next_vec[axis] + raw_delta)), 3)
        actual = round(clamped - next_vec[axis], 3)
        next_vec[axis] = clamped
        if actual != 0:
            deltas[axis] = actual

    if action == "matches":
        for k in VECTOR_KEYS:
            apply_delta(k, (float(dish.taste_vector.get(k, 0.5)) - next_vec[k]) * 0.14)
    elif action == "too_spicy":
        apply_delta("spice", -0.14)
    elif action == "too_oily":
        apply_delta("richness", -0.14)
    elif action == "not_familiar":
        apply_delta("sourness", (next_vec["sourness"] - float(dish.taste_vector.get("sourness", 0.5))) * 0.04)
    elif action == "not_for_me":
        for k in VECTOR_KEYS:
            apply_delta(k, (next_vec[k] - float(dish.taste_vector.get(k, 0.5))) * 0.06)
    elif action == "save":
        for k in VECTOR_KEYS:
            apply_delta(k, (float(dish.taste_vector.get(k, 0.5)) - next_vec[k]) * 0.08)

    now = utc_now()
    profile.taste_vector = next_vec
    profile.updated_at = now

    log = FeedbackLog(
        user_id=user_id,
        dish_id=dish.id,
        action=action,
        note=note,
        vector_delta=deltas,
        created_at=now,
    )
    db.add(log)

    if action in ("matches", "save"):
        dish.community_positive_count += 1
    dish.community_total_count += 1
    dish.updated_at = now

    is_saved = (
        db.scalar(
            select(SavedDish).where(SavedDish.user_id == user_id, SavedDish.dish_id == dish.id)
        )
        is not None
    )
    if action == "save" and not is_saved:
        db.add(SavedDish(user_id=user_id, dish_id=dish.id, created_at=now))
        is_saved = True

    db.commit()
    db.refresh(profile)
    db.refresh(log)

    return {
        "updatedProfile": profile.to_dict(),
        "vectorDelta": deltas,
        "isSaved": is_saved,
        "logId": log.id,
    }
