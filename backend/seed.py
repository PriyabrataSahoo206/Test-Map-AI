"""Standalone idempotent CLI database seed script for TasteMap AI (45 structured dishes)."""
from __future__ import annotations

import json
import re
from pathlib import Path

from sqlalchemy import select

from models import Base, Dish, Restaurant, SessionLocal, engine, utc_now


def _load_seed_from_ts() -> tuple[list[dict], list[dict]]:
    """Parse shared canonical seed records directly from ../src/server/seedData.ts.

    Keeps the Python/SQLAlchemy and Node/SQLite catalogs guaranteed 100% identical.
    """
    ts_path = Path(__file__).resolve().parent.parent / "src" / "server" / "seedData.ts"
    raw = ts_path.read_text(encoding="utf-8")

    rest_block = re.search(r"export const SEED_RESTAURANTS:.*?=\s*(\[.*?\]);", raw, re.S)
    dish_block = re.search(r"export const SEED_DISHES:.*?=\s*(\[.*?\]);", raw, re.S)
    if not rest_block or not dish_block:
        raise RuntimeError("Could not locate seed arrays in src/server/seedData.ts")

    def ts_array_to_json(block: str) -> list[dict]:
        # Strip line comments
        cleaned = re.sub(r"//.*", "", block)
        # Quote object keys
        cleaned = re.sub(r"([{\[,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:", r'\1"\2":', cleaned)
        # Convert single-quoted strings to double-quoted strings safely
        cleaned = re.sub(
            r"'((?:\\'|[^'])*)'",
            lambda m: json.dumps(m.group(1).replace("\\'", "'")),
            cleaned,
        )
        # Remove trailing commas before } or ]
        cleaned = re.sub(r",\s*([}\]])", r"\1", cleaned)
        return json.loads(cleaned)

    return ts_array_to_json(rest_block.group(1)), ts_array_to_json(dish_block.group(1))


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    restaurants, dishes = _load_seed_from_ts()
    now = utc_now()

    with SessionLocal() as db:
        rest_map: dict[tuple[str, str], int] = {}
        for r in restaurants:
            existing = db.scalar(
                select(Restaurant).where(Restaurant.name == r["name"], Restaurant.area == r["area"])
            )
            if existing:
                existing.cuisine_region = r["cuisineRegion"]
                existing.address = r["address"]
                existing.rating = float(r["rating"])
                rest_map[(r["name"], r["area"])] = existing.id
            else:
                obj = Restaurant(
                    name=r["name"],
                    area=r["area"],
                    cuisine_region=r["cuisineRegion"],
                    address=r["address"],
                    rating=float(r["rating"]),
                )
                db.add(obj)
                db.flush()
                rest_map[(r["name"], r["area"])] = obj.id

        for d in dishes:
            rest_id = rest_map[(d["restaurantName"], d["area"])]
            existing_dish = db.scalar(
                select(Dish).where(Dish.restaurant_id == rest_id, Dish.name == d["name"])
            )
            if existing_dish:
                existing_dish.area = d["area"]
                existing_dish.description = d["description"]
                existing_dish.cuisine_region = d["cuisineRegion"]
                existing_dish.meal_types = d["mealTypes"]
                existing_dish.dietary_type = d["dietaryType"]
                existing_dish.is_jain_friendly = bool(d["isJainFriendly"])
                existing_dish.is_gluten_free = bool(d["isGlutenFree"])
                existing_dish.ingredients = d["ingredients"]
                existing_dish.allergens = d["allergens"]
                existing_dish.taste_vector = d["tasteVector"]
                existing_dish.price = int(d["price"])
                existing_dish.prep_minutes = int(d["prepMinutes"])
                existing_dish.is_available = bool(d["isAvailable"])
                existing_dish.data_confidence = d["dataConfidence"]
                existing_dish.updated_at = now
            else:
                db.add(
                    Dish(
                        restaurant_id=rest_id,
                        area=d["area"],
                        name=d["name"],
                        description=d["description"],
                        cuisine_region=d["cuisineRegion"],
                        meal_types=d["mealTypes"],
                        dietary_type=d["dietaryType"],
                        is_jain_friendly=bool(d["isJainFriendly"]),
                        is_gluten_free=bool(d["isGlutenFree"]),
                        ingredients=d["ingredients"],
                        allergens=d["allergens"],
                        taste_vector=d["tasteVector"],
                        price=int(d["price"]),
                        prep_minutes=int(d["prepMinutes"]),
                        is_available=bool(d["isAvailable"]),
                        data_confidence=d["dataConfidence"],
                        community_positive_count=int(d["communityPositiveCount"]),
                        community_total_count=int(d["communityTotalCount"]),
                        updated_at=now,
                    )
                )

        db.commit()
        print(f"Seeded {len(restaurants)} restaurants and {len(dishes)} dishes cleanly.")


if __name__ == "__main__":
    seed()
