"""TasteMap AI ML Engine (Module A + Module C).

Implements:
1. pandas catalogue loading & pre-ranking boolean hard filters (executes BEFORE scoring).
2. scikit-learn MinMaxScaler + cosine_similarity for 6D sensory palate matching.
3. scikit-learn TfidfVectorizer + cosine_similarity for Ingredient/Dish familiarity (zero regional stereotyping).
4. PyTorch TastePreferenceNet(nn.Module) for real-time single-step online preference updates persisted in SQLite.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.preprocessing import MinMaxScaler

from seed_catalogue import CATALOGUE_CSV_PATH, seed_catalogue

SENSORY_COLS = ["spice", "sour", "sweet", "salt", "richness", "texture"]

# Illustrative TasteFit composite weights (summing to 1.00)
W_FLAVOUR = 0.35
W_FAMILIARITY = 0.20
W_DIETARY = 0.15
W_BUDGET = 0.15
W_CONTEXT = 0.10
W_COMMUNITY = 0.05

VALID_SIGNALS = ("matches", "too_spicy", "too_oily", "not_familiar", "save", "not_for_me")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class TastePreferenceNet(nn.Module):
    """Lightweight adaptive neural preference head per user.

    Outputs a bounded sensory adjustment offset and dish-fit residual on top of the
    student's declared 6D Taste Passport vector [spice, sour, sweet, salt, richness, texture].
    """

    def __init__(self, dim: int = 6) -> None:
        super().__init__()
        self.dim_weights = nn.Parameter(torch.ones(dim, dtype=torch.float32))
        self.dim_bias = nn.Parameter(torch.zeros(dim, dtype=torch.float32))
        self.residual_head = nn.Linear(dim, 1)
        nn.init.zeros_(self.residual_head.weight)
        nn.init.zeros_(self.residual_head.bias)

    def forward(self, dish_vec: torch.Tensor, user_vec: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
        """Return (predicted_affinity [0,1], effective_user_vec [1,10])."""
        effective_user = torch.clamp(user_vec + self.dim_bias, min=1.0, max=10.0)
        weighted_diff = (dish_vec - effective_user) * torch.clamp(self.dim_weights, min=0.25, max=2.5)
        dist = torch.norm(weighted_diff, dim=-1, keepdim=True) / (np.sqrt(6.0) * 9.0)
        raw_res = self.residual_head(dish_vec / 10.0)
        affinity = torch.sigmoid((1.0 - dist * 2.2) + raw_res)
        return affinity.squeeze(-1), effective_user

    def export_state(self) -> Dict[str, List[float]]:
        return {
            "dim_weights": [round(float(x), 5) for x in self.dim_weights.detach().tolist()],
            "dim_bias": [round(float(x), 5) for x in self.dim_bias.detach().tolist()],
            "res_weight": [round(float(x), 5) for x in self.residual_head.weight.detach().squeeze(0).tolist()],
            "res_bias": [round(float(x), 5) for x in self.residual_head.bias.detach().tolist()],
        }

    def load_exported_state(self, state: Dict[str, Any]) -> None:
        with torch.no_grad():
            if "dim_weights" in state and len(state["dim_weights"]) == 6:
                self.dim_weights.copy_(torch.tensor(state["dim_weights"], dtype=torch.float32))
            if "dim_bias" in state and len(state["dim_bias"]) == 6:
                self.dim_bias.copy_(torch.tensor(state["dim_bias"], dtype=torch.float32))
            if "res_weight" in state and len(state["res_weight"]) == 6:
                self.residual_head.weight.copy_(torch.tensor([state["res_weight"]], dtype=torch.float32))
            if "res_bias" in state and len(state["res_bias"]) == 1:
                self.residual_head.bias.copy_(torch.tensor(state["res_bias"], dtype=torch.float32))


class TasteMapStore:
    """SQLite persistence layer for Taste Passports, PyTorch weights, and feedback logs."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_schema(self) -> None:
        with self._conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS taste_profiles (
                    uid TEXT PRIMARY KEY,
                    palate_vector_json TEXT NOT NULL,
                    preferred_ingredients_json TEXT NOT NULL DEFAULT '[]',
                    excluded_ingredients_json TEXT NOT NULL DEFAULT '[]',
                    dietary_preference TEXT NOT NULL DEFAULT 'any',
                    default_budget INTEGER NOT NULL DEFAULT 150,
                    home_region TEXT,
                    consent_given INTEGER NOT NULL DEFAULT 1,
                    torch_state_json TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS feedback_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    uid TEXT NOT NULL,
                    dish_id TEXT NOT NULL,
                    dish_name TEXT NOT NULL,
                    signal TEXT NOT NULL,
                    vector_delta_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (uid) REFERENCES taste_profiles(uid) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS saved_dishes (
                    uid TEXT NOT NULL,
                    dish_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (uid, dish_id),
                    FOREIGN KEY (uid) REFERENCES taste_profiles(uid) ON DELETE CASCADE
                );
                """
            )

    def get_profile(self, uid: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM taste_profiles WHERE uid = ?", (uid,)).fetchone()
            if not row:
                return None
            return self._row_to_profile(row)

    def upsert_profile(self, uid: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        existing = self.get_profile(uid)
        now = _now_iso()
        default_vec = {"spice": 5.0, "sour": 4.0, "sweet": 3.0, "salt": 5.5, "richness": 4.5, "texture": 5.0}
        palate = payload.get("palate_vector") or (existing["palate_vector"] if existing else default_vec)
        clamped_palate = {k: round(float(np.clip(palate.get(k, 5.0), 1.0, 10.0)), 2) for k in SENSORY_COLS}
        pref_ing = payload.get("preferred_ingredients") if payload.get("preferred_ingredients") is not None else (
            existing["preferred_ingredients"] if existing else []
        )
        excl_ing = payload.get("excluded_ingredients") if payload.get("excluded_ingredients") is not None else (
            existing["excluded_ingredients"] if existing else []
        )
        dietary = payload.get("dietary_preference") if payload.get("dietary_preference") is not None else (
            existing["dietary_preference"] if existing else "any"
        )
        budget = int(payload.get("default_budget") if payload.get("default_budget") is not None else (
            existing["default_budget"] if existing else 150
        ))
        home_region = payload["home_region"] if "home_region" in payload else (
            existing["home_region"] if existing else None
        )
        consent = bool(payload.get("consent_given", existing["consent_given"] if existing else True))
        torch_state = existing.get("torch_state") if existing else TastePreferenceNet().export_state()

        with self._conn() as conn:
            conn.execute(
                """
                INSERT INTO taste_profiles (
                    uid, palate_vector_json, preferred_ingredients_json,
                    excluded_ingredients_json, dietary_preference, default_budget,
                    home_region, consent_given, torch_state_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(uid) DO UPDATE SET
                    palate_vector_json = excluded.palate_vector_json,
                    preferred_ingredients_json = excluded.preferred_ingredients_json,
                    excluded_ingredients_json = excluded.excluded_ingredients_json,
                    dietary_preference = excluded.dietary_preference,
                    default_budget = excluded.default_budget,
                    home_region = excluded.home_region,
                    consent_given = excluded.consent_given,
                    torch_state_json = excluded.torch_state_json,
                    updated_at = excluded.updated_at
                """,
                (
                    uid,
                    json.dumps(clamped_palate),
                    json.dumps(pref_ing),
                    json.dumps(excl_ing),
                    dietary,
                    budget,
                    home_region,
                    1 if consent else 0,
                    json.dumps(torch_state),
                    now,
                ),
            )
        return self.get_profile(uid)  # type: ignore[return-value]

    def delete_profile(self, uid: str) -> bool:
        with self._conn() as conn:
            cur = conn.execute("DELETE FROM taste_profiles WHERE uid = ?", (uid,))
            return cur.rowcount > 0

    def record_feedback(
        self,
        uid: str,
        dish_id: str,
        dish_name: str,
        signal: str,
        vector_delta: Dict[str, float],
        updated_palate: Dict[str, float],
        torch_state: Dict[str, Any],
    ) -> Dict[str, Any]:
        now = _now_iso()
        with self._conn() as conn:
            conn.execute(
                "UPDATE taste_profiles SET palate_vector_json = ?, torch_state_json = ?, updated_at = ? WHERE uid = ?",
                (json.dumps(updated_palate), json.dumps(torch_state), now, uid),
            )
            cur = conn.execute(
                """
                INSERT INTO feedback_logs (uid, dish_id, dish_name, signal, vector_delta_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (uid, dish_id, dish_name, signal, json.dumps(vector_delta), now),
            )
            if signal == "save":
                conn.execute(
                    "INSERT OR IGNORE INTO saved_dishes (uid, dish_id, created_at) VALUES (?, ?, ?)",
                    (uid, dish_id, now),
                )
            log_id = int(cur.lastrowid or 0)
        return {
            "id": log_id,
            "uid": uid,
            "dish_id": dish_id,
            "dish_name": dish_name,
            "signal": signal,
            "vector_delta": vector_delta,
            "created_at": now,
        }

    def get_feedback_logs(self, uid: str, limit: int = 100) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM feedback_logs WHERE uid = ? ORDER BY created_at DESC, id DESC LIMIT ?",
                (uid, limit),
            ).fetchall()
            return [
                {
                    "id": int(r["id"]),
                    "uid": r["uid"],
                    "dish_id": r["dish_id"],
                    "dish_name": r["dish_name"],
                    "signal": r["signal"],
                    "vector_delta": json.loads(r["vector_delta_json"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    def get_saved_ids(self, uid: str) -> List[str]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT dish_id FROM saved_dishes WHERE uid = ? ORDER BY created_at DESC",
                (uid,),
            ).fetchall()
            return [str(r["dish_id"]) for r in rows]

    @staticmethod
    def _row_to_profile(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "uid": row["uid"],
            "palate_vector": json.loads(row["palate_vector_json"]),
            "preferred_ingredients": json.loads(row["preferred_ingredients_json"]),
            "excluded_ingredients": json.loads(row["excluded_ingredients_json"]),
            "dietary_preference": row["dietary_preference"],
            "default_budget": int(row["default_budget"]),
            "home_region": row["home_region"],
            "consent_given": bool(row["consent_given"]),
            "torch_state": json.loads(row["torch_state_json"]) if row["torch_state_json"] else None,
            "updated_at": row["updated_at"],
        }


class TasteMapMLEngine:
    """Core recommendation & online learning pipeline backed by pandas, scikit-learn, and PyTorch."""

    def __init__(self, csv_path: Path = CATALOGUE_CSV_PATH, db_path: Optional[Path] = None) -> None:
        self.csv_path = csv_path
        if not self.csv_path.exists():
            seed_catalogue(self.csv_path)
        self.store = TasteMapStore(db_path or (self.csv_path.parent / "tastemap_ml.db"))
        self.df = self._load_catalogue()
        self.scaler = MinMaxScaler(feature_range=(0.0, 1.0))
        self.scaled_matrix = self.scaler.fit_transform(self.df[SENSORY_COLS].to_numpy(dtype=np.float64))
        self.tfidf = TfidfVectorizer(ngram_range=(1, 2), lowercase=True)
        self.ingredient_docs = self.df.apply(
            lambda r: f"{str(r['name'])} {str(r['ingredients']).replace('|', ' ')}",
            axis=1,
        ).tolist()
        self.tfidf_matrix = self.tfidf.fit_transform(self.ingredient_docs)

    def _load_catalogue(self) -> pd.DataFrame:
        df = pd.read_csv(self.csv_path)
        df["ingredients"] = df["ingredients"].fillna("")
        df["allergens"] = df["allergens"].fillna("")
        df["meal_types"] = df["meal_types"].fillna("")
        df["is_available"] = df["is_available"].astype(bool)
        df["is_sponsored"] = df["is_sponsored"].astype(bool)
        df["price"] = df["price"].astype(int)
        for col in SENSORY_COLS:
            df[col] = df[col].astype(float).clip(1.0, 10.0)
        return df.reset_index(drop=True)

    @staticmethod
    def _dietary_allowed(dish_label: str, user_rule: str) -> bool:
        rule = (user_rule or "any").strip().lower()
        label = (dish_label or "").strip().lower()
        if rule in ("", "any", "all"):
            return True
        if rule == "veg":
            return label == "veg"
        if rule in ("egg", "eggetarian"):
            return label in ("veg", "egg")
        if rule == "non-veg":
            return label in ("veg", "egg", "non-veg")
        return True

    def apply_hard_filters(
        self,
        dietary_rule: str,
        excluded_ingredients: List[str],
        budget_max: int,
        area: Optional[str] = None,
        meal_type: Optional[str] = None,
        max_spice: Optional[float] = None,
    ) -> Tuple[pd.DataFrame, Dict[str, int]]:
        """Step 2: Deterministic pre-ranking boolean hard filters executed BEFORE scoring."""
        df = self.df.copy()
        counts = {
            "availability": 0,
            "area": 0,
            "budget": 0,
            "meal_type": 0,
            "dietary": 0,
            "excluded_ingredients_or_allergens": 0,
            "max_spice": 0,
        }

        mask = df["is_available"]
        counts["availability"] = int((~mask).sum())
        df = df[mask]

        if area and area.strip() and area.strip().lower() != "all":
            area_mask = df["area"].str.lower() == area.strip().lower()
            counts["area"] = int((~area_mask).sum())
            df = df[area_mask]

        budget_mask = df["price"] <= int(budget_max)
        counts["budget"] = int((~budget_mask).sum())
        df = df[budget_mask]

        if meal_type and meal_type.strip() and meal_type.strip().lower() != "all":
            mt = meal_type.strip().lower()
            meal_mask = df["meal_types"].str.lower().apply(lambda s: mt in [p.strip() for p in s.split("|")])
            counts["meal_type"] = int((~meal_mask).sum())
            df = df[meal_mask]

        diet_mask = df["dietary_label"].apply(lambda lbl: self._dietary_allowed(lbl, dietary_rule))
        counts["dietary"] = int((~diet_mask).sum())
        df = df[diet_mask]

        excluded_tokens = {t.strip().lower() for t in excluded_ingredients if t and t.strip()}
        if excluded_tokens:
            def _is_safe(row: pd.Series) -> bool:
                ing_tokens = {x.strip().lower() for x in str(row["ingredients"]).split("|") if x.strip()}
                alg_tokens = {x.strip().lower() for x in str(row["allergens"]).split("|") if x.strip()}
                return not bool((ing_tokens | alg_tokens) & excluded_tokens)

            safe_mask = df.apply(_is_safe, axis=1)
            counts["excluded_ingredients_or_allergens"] = int((~safe_mask).sum())
            df = df[safe_mask]

        if max_spice is not None:
            spice_mask = df["spice"] <= float(max_spice)
            counts["max_spice"] = int((~spice_mask).sum())
            df = df[spice_mask]

        return df, counts

    def recommend(
        self,
        uid: str,
        budget_max: Optional[int] = None,
        area: Optional[str] = None,
        meal_type: Optional[str] = None,
        dietary_override: Optional[str] = None,
        intent_overrides: Optional[Dict[str, Any]] = None,
        top_k: int = 5,
    ) -> Dict[str, Any]:
        profile = self.store.get_profile(uid) or self.store.upsert_profile(uid, {})
        overrides = intent_overrides or {}

        effective_budget = int(
            budget_max
            if budget_max is not None
            else (overrides.get("max_price") or profile["default_budget"])
        )
        effective_meal = meal_type or overrides.get("meal_type") or None
        effective_diet = dietary_override or overrides.get("dietary_label") or profile["dietary_preference"]
        max_spice = overrides.get("max_spice")

        eligible_df, excluded_counts = self.apply_hard_filters(
            dietary_rule=effective_diet,
            excluded_ingredients=profile["excluded_ingredients"],
            budget_max=effective_budget,
            area=area,
            meal_type=effective_meal,
            max_spice=max_spice,
        )

        # Build query palate vector blending persisted Passport + transient intent hints
        palate = dict(profile["palate_vector"])
        if overrides.get("max_spice") is not None:
            palate["spice"] = float(np.clip(min(palate["spice"], float(overrides["max_spice"])), 1.0, 10.0))
        if overrides.get("min_sour") is not None:
            palate["sour"] = float(np.clip(max(palate["sour"], float(overrides["min_sour"])), 1.0, 10.0))

        user_vec_raw = np.array([[float(palate[k]) for k in SENSORY_COLS]], dtype=np.float64)
        user_vec_scaled = self.scaler.transform(user_vec_raw)

        # Load per-user PyTorch TastePreferenceNet
        net = TastePreferenceNet(dim=6)
        if profile.get("torch_state"):
            net.load_exported_state(profile["torch_state"])
        net.eval()

        saved_ids = set(self.store.get_saved_ids(uid))
        user_logs = self.store.get_feedback_logs(uid, limit=150)
        signal_adjustments: Dict[str, float] = {}
        for log in user_logs:
            did = log["dish_id"]
            sig = log["signal"]
            if sig == "not_for_me":
                signal_adjustments[did] = signal_adjustments.get(did, 0.0) - 0.14
            elif sig == "not_familiar":
                signal_adjustments[did] = signal_adjustments.get(did, 0.0) - 0.07
            elif sig in ("too_spicy", "too_oily"):
                signal_adjustments[did] = signal_adjustments.get(did, 0.0) - 0.06
            elif sig in ("matches", "save"):
                signal_adjustments[did] = signal_adjustments.get(did, 0.0) + 0.03

        if eligible_df.empty:
            return {
                "recommendations": [],
                "total_catalogue": int(len(self.df)),
                "eligible_after_hard_filters": 0,
                "excluded_counts": excluded_counts,
                "applied_filters": {
                    "budget_max": effective_budget,
                    "area": area or "All",
                    "meal_type": effective_meal or "All",
                    "dietary_label": effective_diet,
                    "max_spice": max_spice,
                },
                "effective_palate": palate,
                "sponsored_separate": self._get_sponsored_banner(area),
            }

        # Step 3: scikit-learn cosine similarity & TF-IDF familiarity + PyTorch neural residual
        indices = eligible_df.index.to_numpy()
        dish_scaled_subset = self.scaled_matrix[indices]
        flavour_sims = cosine_similarity(user_vec_scaled, dish_scaled_subset)[0]

        pref_tokens = " ".join(profile["preferred_ingredients"] + (overrides.get("keywords") or []))
        if pref_tokens.strip():
            query_tfidf = self.tfidf.transform([pref_tokens])
            fam_sims = cosine_similarity(query_tfidf, self.tfidf_matrix[indices])[0]
        else:
            fam_sims = np.full(len(indices), 0.45, dtype=np.float64)

        user_tensor = torch.tensor(user_vec_raw, dtype=torch.float32)
        dish_tensor = torch.tensor(eligible_df[SENSORY_COLS].to_numpy(dtype=np.float32), dtype=torch.float32)
        with torch.no_grad():
            torch_affinity, _ = net(dish_tensor, user_tensor)
        torch_scores = torch_affinity.numpy()

        home_region = (profile.get("home_region") or "").strip().lower()
        scored_rows: List[Dict[str, Any]] = []
        for pos, (df_idx, row) in enumerate(eligible_df.iterrows()):
            flavour_sim = float(np.clip(flavour_sims[pos], 0.0, 1.0))
            region_boost = 0.15 if home_region and home_region in str(row["cuisine"]).lower() else 0.0
            familiarity_fit = float(np.clip(fam_sims[pos] * 0.85 + 0.15 + region_boost, 0.0, 1.0))

            dietary_fit = 1.0 if effective_diet not in ("", "any", "all") else 0.92
            price_ratio = float(row["price"]) / max(1.0, float(effective_budget))
            budget_fit = 1.0 if price_ratio <= 0.78 else float(np.clip(1.0 - (price_ratio - 0.78) * 1.4, 0.35, 1.0))

            meal_match = (
                0.55 if effective_meal and effective_meal.lower() in str(row["meal_types"]).lower() else 0.38
            )
            area_match = 0.30 if area and area.lower() == str(row["area"]).lower() else 0.22
            prep_bonus = 0.15 if int(row["prep_minutes"]) <= 15 else 0.10
            context_fit = float(np.clip(meal_match + area_match + prep_bonus, 0.0, 1.0))

            comm_ratio = (float(row["community_positive_count"]) + 1.0) / (
                float(row["community_total_count"]) + 2.0
            )
            community_torch = float(np.clip(0.5 * comm_ratio + 0.5 * float(torch_scores[pos]), 0.0, 1.0))

            base_fit = (
                W_FLAVOUR * flavour_sim
                + W_FAMILIARITY * familiarity_fit
                + W_DIETARY * dietary_fit
                + W_BUDGET * budget_fit
                + W_CONTEXT * context_fit
                + W_COMMUNITY * community_torch
            )
            final_fit = float(np.clip(base_fit + signal_adjustments.get(str(row["id"]), 0.0), 0.0, 1.0))

            scored_rows.append({
                "id": str(row["id"]),
                "restaurant_id": str(row["restaurant_id"]),
                "restaurant_name": str(row["restaurant_name"]),
                "restaurant_rating": float(row["restaurant_rating"]),
                "name": str(row["name"]),
                "price": int(row["price"]),
                "cuisine": str(row["cuisine"]),
                "meal_types": [p.strip() for p in str(row["meal_types"]).split("|") if p.strip()],
                "dietary_label": str(row["dietary_label"]),
                "ingredients": [p.strip() for p in str(row["ingredients"]).split("|") if p.strip()],
                "allergens": [p.strip() for p in str(row["allergens"]).split("|") if p.strip()],
                "taste_vector": {k: float(row[k]) for k in SENSORY_COLS},
                "area": str(row["area"]),
                "prep_minutes": int(row["prep_minutes"]),
                "is_available": bool(row["is_available"]),
                "confidence_flag": str(row["confidence_flag"]),
                "data_source": "DEMO_CATALOGUE",
                "is_saved": str(row["id"]) in saved_ids,
                "allergen_notice": (
                    f"Declared allergens: {', '.join([p.strip() for p in str(row['allergens']).split('|') if p.strip()])}. Confirm ingredients directly with the restaurant."
                    if str(row["allergens"]).strip()
                    else "No declared major allergens in demo catalogue. Confirm ingredients directly with the restaurant."
                ),
                "score_breakdown": {
                    "flavour_cosine_sim": round(flavour_sim, 3),
                    "tfidf_familiarity": round(familiarity_fit, 3),
                    "dietary_fit": round(dietary_fit, 3),
                    "budget_fit": round(budget_fit, 3),
                    "context_fit": round(context_fit, 3),
                    "community_pytorch_residual": round(community_torch, 3),
                    "final_tastefit": round(final_fit, 3),
                },
            })

        scored_rows.sort(key=lambda item: (-item["score_breakdown"]["final_tastefit"], item["price"]))
        top_items = scored_rows[: max(1, min(15, int(top_k)))]
        for rank, item in enumerate(top_items, start=1):
            item["rank"] = rank

        return {
            "recommendations": top_items,
            "total_catalogue": int(len(self.df)),
            "eligible_after_hard_filters": int(len(eligible_df)),
            "excluded_counts": excluded_counts,
            "applied_filters": {
                "budget_max": effective_budget,
                "area": area or "All",
                "meal_type": effective_meal or "All",
                "dietary_label": effective_diet,
                "max_spice": max_spice,
            },
            "effective_palate": palate,
            "sponsored_separate": self._get_sponsored_banner(area),
        }

    def _get_sponsored_banner(self, area: Optional[str]) -> Optional[Dict[str, Any]]:
        """Keep sponsored partner placement strictly separated from organic TasteFit rankings."""
        sponsored = self.df[self.df["is_sponsored"]]
        if area and area.strip() and area.strip().lower() != "all":
            scoped = sponsored[sponsored["area"].str.lower() == area.strip().lower()]
            if not scoped.empty:
                sponsored = scoped
        if sponsored.empty:
            return None
        row = sponsored.iloc[0]
        return {
            "label": "Sponsored Placement (Excluded from Organic TasteFit Score)",
            "restaurant_name": str(row["restaurant_name"]),
            "area": str(row["area"]),
            "data_source": "DEMO_CATALOGUE",
        }

    def apply_feedback(self, uid: str, dish_id: str, signal: str) -> Dict[str, Any]:
        """Run an immediate single-step PyTorch online gradient update + bounded Taste Passport adjustment."""
        if signal not in VALID_SIGNALS:
            raise ValueError(f"Unsupported feedback signal: {signal}")

        matched = self.df[self.df["id"] == dish_id]
        if matched.empty:
            raise KeyError(f"Dish not found: {dish_id}")

        row = matched.iloc[0]
        profile = self.store.get_profile(uid) or self.store.upsert_profile(uid, {})
        cur_palate = dict(profile["palate_vector"])
        dish_vals = {k: float(row[k]) for k in SENSORY_COLS}

        # Explicit bounded palate update rules (1.0 - 10.0 scale)
        next_palate = dict(cur_palate)
        if signal == "too_spicy":
            next_palate["spice"] = float(np.clip(cur_palate["spice"] - 1.5, 1.0, 10.0))
        elif signal == "too_oily":
            next_palate["richness"] = float(np.clip(cur_palate["richness"] - 1.5, 1.0, 10.0))
        elif signal == "matches":
            for k in SENSORY_COLS:
                next_palate[k] = float(np.clip(cur_palate[k] + (dish_vals[k] - cur_palate[k]) * 0.16, 1.0, 10.0))
        elif signal == "save":
            for k in SENSORY_COLS:
                next_palate[k] = float(np.clip(cur_palate[k] + (dish_vals[k] - cur_palate[k]) * 0.10, 1.0, 10.0))
        elif signal == "not_for_me":
            for k in SENSORY_COLS:
                next_palate[k] = float(np.clip(cur_palate[k] + (cur_palate[k] - dish_vals[k]) * 0.08, 1.0, 10.0))
        elif signal == "not_familiar":
            next_palate["sour"] = float(np.clip(cur_palate["sour"] + (cur_palate["sour"] - dish_vals["sour"]) * 0.05, 1.0, 10.0))

        vector_delta = {
            k: round(next_palate[k] - cur_palate[k], 2)
            for k in SENSORY_COLS
            if abs(next_palate[k] - cur_palate[k]) >= 0.01
        }
        next_palate = {k: round(v, 2) for k, v in next_palate.items()}

        # PyTorch online gradient update step (single Adam step toward target affinity)
        net = TastePreferenceNet(dim=6)
        if profile.get("torch_state"):
            net.load_exported_state(profile["torch_state"])
        net.train()
        optimizer = torch.optim.Adam(net.parameters(), lr=0.06)
        criterion = nn.MSELoss()

        target_value = 0.92 if signal in ("matches", "save") else (0.12 if signal == "not_for_me" else 0.25)
        dish_t = torch.tensor([[dish_vals[k] for k in SENSORY_COLS]], dtype=torch.float32)
        user_t = torch.tensor([[next_palate[k] for k in SENSORY_COLS]], dtype=torch.float32)
        target_t = torch.tensor([target_value], dtype=torch.float32)

        optimizer.zero_grad()
        pred, _ = net(dish_t, user_t)
        loss = criterion(pred, target_t)
        loss.backward()
        optimizer.step()

        with torch.no_grad():
            net.dim_bias.clamp_(-2.5, 2.5)
            net.dim_weights.clamp_(0.25, 2.5)

        log_entry = self.store.record_feedback(
            uid=uid,
            dish_id=dish_id,
            dish_name=str(row["name"]),
            signal=signal,
            vector_delta=vector_delta,
            updated_palate=next_palate,
            torch_state=net.export_state(),
        )

        return {
            "log": log_entry,
            "updated_palate": next_palate,
            "vector_delta": vector_delta,
            "torch_loss": round(float(loss.item()), 5),
            "torch_weights": net.export_state()["dim_weights"],
        }
