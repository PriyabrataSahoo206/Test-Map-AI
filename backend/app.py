"""TasteMap AI — Production Flask Backend (ML Engine + Guardrailed Gemini Sidecar).

Endpoints:
- GET    /api/health
- GET    /api/catalogue
- POST   /api/parse-intent
- POST   /api/profile
- GET    /api/profile/<uid>
- PUT    /api/profile/<uid>
- DELETE /api/profile/<uid>
- POST   /api/recommend
- POST   /api/feedback
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Dict, List, Optional

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
from pydantic import BaseModel, Field, ValidationError

from llm_sidecar import explain_dish_match, parse_intent
from ml_engine import TasteMapMLEngine, VALID_SIGNALS
from seed_catalogue import seed_catalogue

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = Path(os.getenv("CATALOGUE_CSV_PATH", str(BASE_DIR / "data" / "demo_menu_catalogue.csv")))
DB_PATH = Path(os.getenv("SQLITE_DB_PATH", str(BASE_DIR / "data" / "tastemap_ml.db")))

if not CSV_PATH.exists():
    seed_catalogue(CSV_PATH)

engine = TasteMapMLEngine(csv_path=CSV_PATH, db_path=DB_PATH)

app = Flask(__name__)
allowed_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
CORS(app, origins=allowed_origins, supports_credentials=True)


# --- Pydantic Request Schemas ---

class PalateVectorSchema(BaseModel):
    spice: float = Field(default=5.0, ge=1.0, le=10.0)
    sour: float = Field(default=4.0, ge=1.0, le=10.0)
    sweet: float = Field(default=3.0, ge=1.0, le=10.0)
    salt: float = Field(default=5.5, ge=1.0, le=10.0)
    richness: float = Field(default=4.5, ge=1.0, le=10.0)
    texture: float = Field(default=5.0, ge=1.0, le=10.0)


class ProfilePayloadSchema(BaseModel):
    uid: Optional[str] = Field(default=None, min_length=1, max_length=128)
    palate_vector: Optional[PalateVectorSchema] = None
    preferred_ingredients: Optional[List[str]] = Field(default=None, max_length=25)
    excluded_ingredients: Optional[List[str]] = Field(default=None, max_length=25)
    dietary_preference: Optional[str] = Field(default=None, pattern="^(any|veg|egg|non-veg)$")
    default_budget: Optional[int] = Field(default=None, ge=50, le=2000)
    home_region: Optional[str] = Field(default=None, max_length=64)
    consent_given: Optional[bool] = True


class ParseIntentRequestSchema(BaseModel):
    query: str = Field(default="", max_length=300)
    use_llm: bool = True


class RecommendRequestSchema(BaseModel):
    uid: str = Field(min_length=1, max_length=128)
    budget_max: Optional[int] = Field(default=None, ge=50, le=2000)
    area: Optional[str] = Field(default=None, max_length=64)
    meal_type: Optional[str] = Field(default=None, max_length=32)
    dietary_override: Optional[str] = Field(default=None, pattern="^(|any|veg|egg|non-veg)$")
    query: str = Field(default="", max_length=300)
    use_llm: bool = True
    top_k: int = Field(default=5, ge=1, le=15)


class FeedbackRequestSchema(BaseModel):
    uid: str = Field(min_length=1, max_length=128)
    dish_id: str = Field(min_length=1, max_length=64)
    signal: str = Field(min_length=1, max_length=32)


def _validation_error_response(exc: ValidationError):
    return jsonify({"error": "Validation failed", "details": exc.errors()}), 422


# --- Routes ---

@app.get("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "service": "TasteMap AI Python ML Backend",
        "data_source": "DEMO_CATALOGUE",
        "dish_count": int(len(engine.df)),
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "use_llm": os.getenv("USE_LLM", "false").strip().lower() in ("true", "1", "yes"),
    })


@app.get("/api/catalogue")
def get_catalogue():
    area = (request.args.get("area") or "").strip().lower()
    dietary = (request.args.get("dietary") or "").strip().lower()
    df = engine.df.copy()
    if area and area != "all":
        df = df[df["area"].str.lower() == area]
    if dietary and dietary != "any":
        df = df[df["dietary_label"].str.lower() == dietary]

    records = []
    for _, r in df.iterrows():
        records.append({
            "id": str(r["id"]),
            "restaurant_id": str(r["restaurant_id"]),
            "restaurant_name": str(r["restaurant_name"]),
            "is_sponsored": bool(r["is_sponsored"]),
            "name": str(r["name"]),
            "price": int(r["price"]),
            "cuisine": str(r["cuisine"]),
            "meal_types": [p.strip() for p in str(r["meal_types"]).split("|") if p.strip()],
            "dietary_label": str(r["dietary_label"]),
            "ingredients": [p.strip() for p in str(r["ingredients"]).split("|") if p.strip()],
            "allergens": [p.strip() for p in str(r["allergens"]).split("|") if p.strip()],
            "taste_vector": {
                "spice": float(r["spice"]),
                "sour": float(r["sour"]),
                "sweet": float(r["sweet"]),
                "salt": float(r["salt"]),
                "richness": float(r["richness"]),
                "texture": float(r["texture"]),
            },
            "area": str(r["area"]),
            "is_available": bool(r["is_available"]),
            "confidence_flag": str(r["confidence_flag"]),
            "data_source": "DEMO_CATALOGUE",
        })

    return jsonify({
        "dishes": records,
        "total": len(records),
        "areas": sorted(engine.df["area"].unique().tolist()),
        "governance_notice": (
            "Prototype Demo Catalogue: Menu items and sensory tags marked 'ESTIMATED' are illustrative. "
            "Confirm ingredients directly with the restaurant if you have food allergies."
        ),
    })


@app.post("/api/parse-intent")
def parse_intent_route():
    try:
        body = ParseIntentRequestSchema.model_validate(request.get_json(silent=True) or {})
    except ValidationError as exc:
        return _validation_error_response(exc)
    return jsonify(parse_intent(body.query, force_llm=body.use_llm))


@app.post("/api/profile")
def create_or_upsert_profile():
    try:
        body = ProfilePayloadSchema.model_validate(request.get_json(silent=True) or {})
    except ValidationError as exc:
        return _validation_error_response(exc)

    if not body.uid:
        return jsonify({"error": "uid is required"}), 422

    data = body.model_dump(exclude_none=True)
    if body.palate_vector is not None:
        data["palate_vector"] = body.palate_vector.model_dump()
    profile = engine.store.upsert_profile(body.uid, data)
    return jsonify({"profile": profile}), 201


@app.get("/api/profile/<uid>")
def get_profile(uid: str):
    profile = engine.store.get_profile(uid)
    if not profile:
        return jsonify({"error": "Profile not found"}), 404
    return jsonify({
        "profile": profile,
        "feedback_logs": engine.store.get_feedback_logs(uid, limit=100),
        "saved_dish_ids": engine.store.get_saved_ids(uid),
    })


@app.put("/api/profile/<uid>")
def update_profile(uid: str):
    try:
        body = ProfilePayloadSchema.model_validate(request.get_json(silent=True) or {})
    except ValidationError as exc:
        return _validation_error_response(exc)

    data = body.model_dump(exclude_none=True)
    if body.palate_vector is not None:
        data["palate_vector"] = body.palate_vector.model_dump()
    profile = engine.store.upsert_profile(uid, data)
    return jsonify({"profile": profile})


@app.delete("/api/profile/<uid>")
def delete_profile(uid: str):
    deleted = engine.store.delete_profile(uid)
    if not deleted:
        return jsonify({"error": "Profile not found"}), 404
    return jsonify({"ok": True, "message": "Taste Passport and feedback history permanently deleted."})


@app.post("/api/recommend")
def recommend_route():
    try:
        body = RecommendRequestSchema.model_validate(request.get_json(silent=True) or {})
    except ValidationError as exc:
        return _validation_error_response(exc)

    # Step 1: Optional guardrailed intent parsing -> form fallback
    intent = parse_intent(body.query, force_llm=body.use_llm) if body.query.strip() else {
        "max_price": None,
        "max_spice": None,
        "min_sour": None,
        "dietary_label": None,
        "meal_type": None,
        "keywords": [],
        "fallback_used": True,
        "source": "form_only",
    }

    # Steps 2 & 3: pandas hard filters BEFORE scoring + scikit-learn cosine/TF-IDF + PyTorch residual
    result = engine.recommend(
        uid=body.uid,
        budget_max=body.budget_max,
        area=body.area,
        meal_type=body.meal_type,
        dietary_override=body.dietary_override or None,
        intent_overrides=intent,
        top_k=body.top_k,
    )

    # Step 4: Attribute-traceable explainer sitting strictly outside the ranker
    budget_used = int(result["applied_filters"]["budget_max"])
    for item in result["recommendations"]:
        expl = explain_dish_match(item, result["effective_palate"], budget_used, use_llm=body.use_llm)
        item["why_match"] = expl["reasons"]
        item["explanation_source"] = expl["source"]

    result["intent"] = intent
    result["governance_notice"] = (
        "Prototype Demo Catalogue: Menu items and sensory tags marked 'ESTIMATED' are illustrative for concept testing. "
        "TasteMap AI does not guarantee allergen safety—confirm ingredients directly with the restaurant."
    )
    return jsonify(result)


@app.post("/api/feedback")
def feedback_route():
    try:
        body = FeedbackRequestSchema.model_validate(request.get_json(silent=True) or {})
    except ValidationError as exc:
        return _validation_error_response(exc)

    if body.signal not in VALID_SIGNALS:
        return jsonify({"error": f"Invalid signal. Allowed: {list(VALID_SIGNALS)}"}), 422

    try:
        res = engine.apply_feedback(body.uid, body.dish_id, body.signal)
        return jsonify(res), 201
    except KeyError as exc:
        return jsonify({"error": str(exc)}), 404


if __name__ == "__main__":
    port = int(os.getenv("FLASK_PORT", "5000"))
    debug = os.getenv("FLASK_ENV", "development").lower() == "development"
    app.run(host="0.0.0.0", port=port, debug=debug)
