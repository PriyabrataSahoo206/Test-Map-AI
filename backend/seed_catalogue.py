"""Idempotent seeder generating data/demo_menu_catalogue.csv with 45 Indian student dishes.

Every row carries explicit governance columns:
- data_source="DEMO_CATALOGUE"
- confidence_flag="VERIFIED" | "ESTIMATED"
- Sensory axes on a 1.0 - 10.0 scale: spice, sour, sweet, salt, richness, texture
- Prices strictly in INR ₹60 - ₹240
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Any

import pandas as pd

DATA_DIR = Path(__file__).resolve().parent / "data"
CATALOGUE_CSV_PATH = DATA_DIR / "demo_menu_catalogue.csv"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def build_restaurants() -> List[Dict[str, Any]]:
    return [
        {"restaurant_id": "rest_utkal", "restaurant_name": "Utkal Kitchen House", "area": "Koramangala", "rating": 4.5, "is_sponsored": False},
        {"restaurant_id": "rest_ballygunge", "restaurant_name": "Ballygunge Tiffin Room", "area": "Koramangala", "rating": 4.4, "is_sponsored": False},
        {"restaurant_id": "rest_malgudi", "restaurant_name": "Malgudi Darshini", "area": "Indiranagar", "rating": 4.6, "is_sponsored": False},
        {"restaurant_id": "rest_amritsari", "restaurant_name": "Amritsari Kulcha Hub", "area": "BTM Layout", "rating": 4.3, "is_sponsored": True},
        {"restaurant_id": "rest_deccan", "restaurant_name": "Deccan Bawarchi Mess", "area": "BTM Layout", "rating": 4.4, "is_sponsored": False},
        {"restaurant_id": "rest_sahyadri", "restaurant_name": "Sahyadri Poli Bhaji", "area": "HSR Layout", "rating": 4.5, "is_sponsored": False},
        {"restaurant_id": "rest_magadh", "restaurant_name": "Magadh Litti Corner", "area": "Koramangala", "rating": 4.2, "is_sponsored": False},
        {"restaurant_id": "rest_thaliwala", "restaurant_name": "Thaliwala Kathiyawad", "area": "HSR Layout", "rating": 4.4, "is_sponsored": False},
        {"restaurant_id": "rest_mistyhills", "restaurant_name": "Misty Hills Momo Bar", "area": "Indiranagar", "rating": 4.5, "is_sponsored": False},
        {"restaurant_id": "rest_nightcanteen", "restaurant_name": "Hostel Night Canteen", "area": "BTM Layout", "rating": 4.1, "is_sponsored": False},
    ]


def build_catalogue_rows() -> List[Dict[str, Any]]:
    ts = _now_iso()
    rest_map = {r["restaurant_id"]: r for r in build_restaurants()}

    # 45 diverse regional Indian & Indo-Chinese student dishes priced ₹60–₹240
    # Sensory values are on the 1.0–10.0 Taste Passport scale.
    raw_dishes = [
        # --- ODIA (5) ---
        ("dish_01", "rest_utkal", "Pakhala Bhata with Aloo Bharta & Badi Chura", 135, "Odia", "lunch", "veg", "rice|curd|potato|mustard oil|green chili|lentils|lemon", "dairy", 2.8, 7.5, 1.5, 5.8, 2.4, 3.6, True, "VERIFIED", 38, 42, 15),
        ("dish_02", "rest_utkal", "Dalma with Steamed Arwa Rice", 145, "Odia", "lunch|dinner", "veg", "toor dal|rice|pumpkin|raw papaya|brinjal|cumin|ghee|ginger", "dairy", 3.0, 2.8, 3.4, 5.2, 3.5, 3.2, True, "VERIFIED", 44, 48, 20),
        ("dish_03", "rest_utkal", "Santula Boiled Veg Medley", 115, "Odia", "dinner", "veg", "potato|carrot|beans|brinjal|raw papaya|garlic|mustard oil|green chili", "", 2.4, 1.8, 2.8, 4.8, 2.0, 3.8, True, "VERIFIED", 24, 28, 18),
        ("dish_04", "rest_utkal", "Chhatu Besara (Mushroom Mustard Curry)", 165, "Odia", "lunch|dinner", "veg", "mushroom|mustard seeds|garlic|tomato|mustard oil|turmeric|dried mango", "", 6.2, 5.6, 1.4, 6.0, 4.6, 5.2, True, "ESTIMATED", 19, 25, 22),
        ("dish_05", "rest_utkal", "Aloo Dum & Dahi Vada Plate", 110, "Odia", "breakfast|snack", "veg", "urad dal|curd|potato|onion|sev|cumin|green chili|tamarind", "dairy", 6.4, 6.8, 2.8, 6.5, 4.2, 4.8, True, "VERIFIED", 51, 56, 12),

        # --- BENGALI (5) ---
        ("dish_06", "rest_ballygunge", "Bhapa Dim Curry & Gobindobhog Rice", 155, "Bengali", "lunch|dinner", "egg", "egg|mustard seeds|coconut|rice|green chili|mustard oil|turmeric", "egg", 5.2, 2.0, 2.6, 5.8, 5.8, 4.2, True, "VERIFIED", 33, 37, 20),
        ("dish_07", "rest_ballygunge", "Bengali Khichuri & Begun Bhaja", 150, "Bengali", "lunch|dinner", "veg", "moong dal|rice|brinjal|ghee|ginger|bay leaf|turmeric|peas", "dairy", 2.6, 1.4, 3.8, 5.2, 5.0, 3.4, True, "VERIFIED", 41, 44, 22),
        ("dish_08", "rest_ballygunge", "Kosha Chicken with Luchi (3 pcs)", 230, "Bengali", "dinner", "non-veg", "chicken|onion|garlic|ginger|mustard oil|whole spices|wheat flour", "gluten", 7.2, 2.0, 2.4, 6.8, 8.6, 6.4, True, "VERIFIED", 47, 52, 26),
        ("dish_09", "rest_ballygunge", "Shukto Mixed Comfort Curry & Rice", 160, "Bengali", "lunch", "veg", "potato|drumstick|bitter gourd|raw banana|milk|poppy seeds|ginger|rice", "dairy", 1.8, 1.2, 4.8, 4.4, 4.0, 3.6, True, "ESTIMATED", 15, 20, 22),
        ("dish_10", "rest_ballygunge", "Kolkata Egg Chicken Roll", 135, "Bengali", "snack|dinner", "non-veg", "chicken|egg|wheat flour|onion|lemon|green chili|chaat masala", "gluten|egg", 6.6, 4.8, 1.6, 7.2, 6.2, 7.2, True, "VERIFIED", 62, 68, 14),

        # --- SOUTH INDIAN (6) ---
        ("dish_11", "rest_malgudi", "Ghee Podi Thatte Idli (2 pcs)", 95, "South Indian", "breakfast|snack", "veg", "rice|urad dal|ghee|roasted lentils|red chili|coconut", "dairy", 4.8, 2.8, 1.8, 5.6, 5.8, 3.0, True, "VERIFIED", 74, 80, 10),
        ("dish_12", "rest_malgudi", "Bisi Bele Bath with Boondi", 115, "South Indian", "lunch|dinner", "veg", "rice|toor dal|tamarind|ghee|carrot|peas|cashew|boondi", "dairy|tree nuts", 5.4, 6.2, 3.0, 6.4, 6.2, 4.4, True, "VERIFIED", 55, 62, 12),
        ("dish_13", "rest_malgudi", "Tempered Curd Rice with Pomegranate", 90, "South Indian", "lunch|dinner", "veg", "rice|curd|milk|mustard seeds|curry leaves|pomegranate|ginger|green chili", "dairy", 1.8, 6.0, 2.8, 4.8, 4.5, 2.4, True, "VERIFIED", 49, 53, 8),
        ("dish_14", "rest_malgudi", "Crispy Benne Masala Dosa", 120, "South Indian", "breakfast|snack|dinner", "veg", "rice|urad dal|butter|potato|onion|turmeric|coconut", "dairy", 3.6, 2.4, 2.0, 5.8, 7.2, 8.6, True, "VERIFIED", 83, 90, 14),
        ("dish_15", "rest_malgudi", "Malabar Parotta & Veg Kurma", 130, "South Indian", "dinner", "veg", "wheat flour|coconut|cashew|potato|carrot|peas|fennel|curry leaves", "gluten|tree nuts", 3.4, 1.6, 3.4, 5.2, 6.8, 7.6, True, "VERIFIED", 41, 45, 15),
        ("dish_16", "rest_malgudi", "Spicy Lemon Rasam Rice Bowl", 99, "South Indian", "lunch|dinner", "veg", "rice|tomato|tamarind|black pepper|garlic|lemon|cumin|coriander", "", 5.8, 8.6, 1.2, 6.2, 1.8, 2.2, True, "VERIFIED", 31, 36, 10),

        # --- NORTH INDIAN / PUNJABI (5) ---
        ("dish_17", "rest_amritsari", "Amritsari Aloo Kulcha with Chole", 145, "North Indian", "breakfast|lunch", "veg", "wheat flour|potato|butter|chickpeas|onion|dried mango|coriander", "gluten|dairy", 6.0, 5.2, 1.6, 7.2, 8.0, 8.4, True, "VERIFIED", 58, 64, 18),
        ("dish_18", "rest_amritsari", "Home-Style Rajma Chawal Bowl", 135, "North Indian", "lunch|dinner", "veg", "kidney beans|rice|tomato|onion|ginger|garlic|butter|cumin", "dairy", 4.4, 3.2, 2.2, 6.0, 5.4, 3.6, True, "VERIFIED", 69, 74, 15),
        ("dish_19", "rest_amritsari", "Kadhi Pakora with Jeera Rice", 130, "North Indian", "lunch|dinner", "veg", "curd|besan|rice|onion|turmeric|fenugreek|red chili|cumin", "dairy", 4.2, 7.8, 1.8, 6.2, 4.8, 3.8, True, "VERIFIED", 37, 41, 16),
        ("dish_20", "rest_amritsari", "Paneer Bhurji & 2 Phulkas", 175, "North Indian", "lunch|dinner", "veg", "paneer|tomato|onion|green chili|peas|wheat flour|butter", "dairy|gluten", 5.0, 2.4, 2.4, 6.2, 6.6, 5.2, True, "VERIFIED", 46, 51, 18),
        ("dish_21", "rest_amritsari", "Creamy Dal Makhani & Garlic Naan", 215, "North Indian", "dinner", "veg", "urad dal|kidney beans|butter|cream|tomato|garlic|wheat flour", "dairy|gluten", 3.0, 2.2, 3.6, 6.0, 9.4, 3.2, True, "VERIFIED", 64, 70, 22),

        # --- HYDERABADI (4) ---
        ("dish_22", "rest_deccan", "Hyderabadi Chicken Dum Biryani (Half)", 185, "South Indian", "lunch|dinner", "non-veg", "chicken|rice|curd|onion|mint|saffron|whole spices|ghee|peanut", "dairy|peanuts", 7.8, 3.0, 1.8, 7.2, 7.6, 5.6, True, "VERIFIED", 88, 95, 16),
        ("dish_23", "rest_deccan", "Khatti Dal & Tala Hua Paneer Bowl", 160, "South Indian", "lunch|dinner", "veg", "toor dal|tamarind|paneer|garlic|curry leaves|rice|red chili", "dairy", 5.6, 8.0, 1.4, 6.4, 4.4, 4.6, True, "ESTIMATED", 22, 28, 18),
        ("dish_24", "rest_deccan", "Double Egg Zafrani Biryani", 145, "South Indian", "lunch|dinner", "egg", "egg|rice|curd|onion|mint|saffron|whole spices|ghee", "egg|dairy", 6.4, 2.8, 2.0, 6.6, 6.2, 4.8, True, "VERIFIED", 49, 54, 15),
        ("dish_25", "rest_deccan", "Baghara Baingan & 2 Rumali Roti", 170, "South Indian", "dinner", "veg", "brinjal|peanut|sesame|coconut|tamarind|onion|wheat flour", "peanuts|sesame|gluten", 6.2, 6.0, 2.2, 6.4, 7.4, 4.2, False, "VERIFIED", 27, 33, 20),

        # --- MAHARASHTRIAN (4) ---
        ("dish_26", "rest_sahyadri", "Kanda Poha with Sev & Lemon", 75, "West Indian", "breakfast|snack", "veg", "poha|onion|peanut|lemon|green chili|curry leaves|sev|turmeric", "peanuts", 3.2, 5.4, 2.8, 5.8, 2.8, 5.8, True, "VERIFIED", 61, 66, 10),
        ("dish_27", "rest_sahyadri", "Puneri Misal Pav (2 Pav)", 110, "West Indian", "breakfast|snack|lunch", "veg", "moth beans|wheat flour|butter|farsan|onion|lemon|chili|garlic", "gluten|dairy", 9.0, 4.8, 1.6, 7.2, 5.2, 8.8, True, "VERIFIED", 53, 60, 12),
        ("dish_28", "rest_sahyadri", "Pithla Bhakri with Thecha", 140, "West Indian", "lunch|dinner", "veg", "besan|jowar flour|green chili|garlic|peanut|mustard seeds|curry leaves", "peanuts", 7.6, 2.2, 1.4, 6.4, 3.4, 5.4, True, "VERIFIED", 29, 33, 18),
        ("dish_29", "rest_sahyadri", "Sabudana Khichdi with Curd", 105, "West Indian", "breakfast|snack", "veg", "sabudana|peanut|potato|curd|green chili|lemon|cumin|ghee", "peanuts|dairy", 3.0, 3.4, 3.2, 5.0, 4.2, 6.2, True, "VERIFIED", 35, 39, 12),

        # --- BIHARI (4) ---
        ("dish_30", "rest_magadh", "Ghee-Dipped Litti Chokha (3 pcs)", 130, "Bihari", "lunch|snack|dinner", "veg", "wheat flour|sattu|ghee|brinjal|tomato|potato|mustard oil|garlic|lemon", "gluten|dairy", 6.4, 5.6, 1.2, 6.8, 6.8, 7.8, True, "VERIFIED", 48, 52, 16),
        ("dish_31", "rest_magadh", "Sattu Stuffed Paratha & Curd", 120, "Bihari", "breakfast|lunch|dinner", "veg", "wheat flour|sattu|onion|lemon|green chili|curd|mustard oil|ajwain", "gluten|dairy", 5.2, 4.6, 1.4, 6.4, 4.8, 7.0, True, "VERIFIED", 39, 43, 14),
        ("dish_32", "rest_magadh", "Bihari Champaran Style Chicken Handi", 225, "Bihari", "dinner", "non-veg", "chicken|garlic|onion|mustard oil|whole spices|wheat flour|red chili", "gluten", 8.4, 2.0, 1.2, 7.4, 7.8, 5.8, True, "ESTIMATED", 28, 34, 25),
        ("dish_33", "rest_magadh", "Chana Ghugni & Chura Fry", 90, "Bihari", "snack", "veg", "black chickpeas|poha|onion|green chili|mustard oil|cumin|lemon", "", 6.0, 4.2, 1.4, 6.6, 2.8, 8.2, True, "VERIFIED", 25, 29, 10),

        # --- GUJARATI-RAJASTHANI (4) ---
        ("dish_34", "rest_thaliwala", "Gujarati Sweet-Tangy Dal Khichdi", 135, "West Indian", "lunch|dinner", "veg", "rice|moong dal|curd|besan|jaggery|ghee|curry leaves|cumin", "dairy", 1.8, 4.4, 6.2, 4.8, 4.4, 2.6, True, "VERIFIED", 44, 49, 16),
        ("dish_35", "rest_thaliwala", "Sev Tamatar Nu Shaak & 3 Rotis", 145, "West Indian", "lunch|dinner", "veg", "tomato|sev|jaggery|ghee|wheat flour|cumin|turmeric|coriander", "gluten|dairy", 4.6, 5.6, 5.4, 6.0, 5.2, 6.6, True, "VERIFIED", 38, 42, 15),
        ("dish_36", "rest_thaliwala", "Mini Dal Baati Churma Box", 195, "West Indian", "lunch|dinner", "veg", "wheat flour|ghee|toor dal|moong dal|jaggery|cardamom|cumin", "gluten|dairy", 4.8, 2.2, 6.8, 5.6, 9.0, 7.8, True, "VERIFIED", 52, 56, 22),
        ("dish_37", "rest_thaliwala", "Khaman Dhokla Snack Box (4 pcs)", 85, "West Indian", "breakfast|snack", "veg", "besan|lemon|sugar|mustard seeds|green chili|curry leaves|coriander", "", 2.6, 5.8, 6.4, 5.0, 1.8, 3.6, True, "VERIFIED", 43, 47, 8),

        # --- NORTH-EAST / INDO-CHINESE (4) ---
        ("dish_38", "rest_mistyhills", "Steamed Veg Darjeeling Momos (8 pcs)", 115, "Indo-Chinese", "snack|dinner", "veg", "wheat flour|cabbage|carrot|paneer|ginger|garlic|soy sauce|red chili", "gluten|dairy|soy", 6.2, 3.6, 1.6, 6.4, 3.4, 4.2, True, "VERIFIED", 57, 62, 14),
        ("dish_39", "rest_mistyhills", "Chicken Thukpa Noodle Soup", 155, "Indo-Chinese", "dinner", "non-veg", "chicken|wheat noodles|cabbage|carrot|ginger|garlic|lemon|soy sauce", "gluten|soy", 4.4, 4.6, 1.4, 6.2, 2.8, 4.6, True, "VERIFIED", 41, 45, 16),
        ("dish_40", "rest_mistyhills", "Clear Veg Thukpa Bowl", 130, "Indo-Chinese", "lunch|dinner", "veg", "wheat noodles|mushroom|cabbage|carrot|ginger|garlic|soy sauce|lemon", "gluten|soy", 2.8, 3.8, 1.8, 5.6, 2.0, 4.4, True, "VERIFIED", 30, 34, 15),
        ("dish_41", "rest_mistyhills", "Smoked Chicken & Bamboo Shoot Rice", 195, "Indo-Chinese", "lunch|dinner", "non-veg", "chicken|rice|bamboo shoot|garlic|ginger|green chili|coriander", "", 5.6, 4.8, 1.2, 6.4, 3.6, 5.2, True, "ESTIMATED", 18, 23, 18),

        # --- PAN-INDIAN HOSTEL STAPLES (4) ---
        ("dish_42", "rest_nightcanteen", "Double Masala Cheese Maggi", 85, "Indo-Chinese", "snack|dinner", "veg", "wheat noodles|cheese|butter|peas|carrot|green chili|masala", "gluten|dairy", 5.8, 1.6, 1.8, 8.2, 7.2, 4.8, True, "VERIFIED", 72, 80, 10),
        ("dish_43", "rest_nightcanteen", "Egg Fried Rice & Manchurian Dry", 155, "Indo-Chinese", "dinner", "egg", "rice|egg|cabbage|carrot|soy sauce|garlic|spring onion|wheat flour", "egg|soy|gluten", 6.2, 3.4, 2.4, 8.0, 6.0, 7.4, True, "VERIFIED", 51, 59, 15),
        ("dish_44", "rest_nightcanteen", "Mumbai Masala Toast & Bun Maska", 65, "West Indian", "breakfast|snack", "veg", "bread|potato|cheese|butter|mint chutney|onion|chaat masala", "gluten|dairy", 4.2, 3.4, 4.0, 6.6, 7.4, 8.2, True, "ESTIMATED", 29, 34, 10),
        ("dish_45", "rest_nightcanteen", "Boiled Egg Bhurji Pav (3 Eggs)", 115, "North Indian", "breakfast|dinner", "egg", "egg|wheat flour|butter|tomato|onion|green chili|black pepper|coriander", "egg|gluten|dairy", 5.6, 2.4, 1.6, 7.0, 6.4, 5.6, True, "VERIFIED", 44, 49, 12),
    ]

    rows: List[Dict[str, Any]] = []
    for item in raw_dishes:
        (
            dish_id, rest_id, name, price, cuisine, meal_types, dietary_label,
            ingredients, allergens, spice, sour, sweet, salt, richness, texture,
            is_available, confidence_flag, pos_count, tot_count, prep_minutes,
        ) = item
        rest = rest_map[rest_id]
        rows.append({
            "id": dish_id,
            "restaurant_id": rest_id,
            "restaurant_name": rest["restaurant_name"],
            "is_sponsored": bool(rest["is_sponsored"]),
            "restaurant_rating": float(rest["rating"]),
            "name": name,
            "price": int(price),
            "cuisine": cuisine,
            "meal_types": meal_types,
            "dietary_label": dietary_label,
            "ingredients": ingredients,
            "allergens": allergens,
            "spice": float(spice),
            "sour": float(sour),
            "sweet": float(sweet),
            "salt": float(salt),
            "richness": float(richness),
            "texture": float(texture),
            "area": rest["area"],
            "prep_minutes": int(prep_minutes),
            "is_available": bool(is_available),
            "community_positive_count": int(pos_count),
            "community_total_count": int(tot_count),
            "confidence_flag": confidence_flag,
            "data_source": "DEMO_CATALOGUE",
            "updated_at": ts,
        })
    return rows


def seed_catalogue(output_path: Path = CATALOGUE_CSV_PATH) -> pd.DataFrame:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(build_catalogue_rows())
    df.to_csv(output_path, index=False)
    print(f"Seeded {len(df)} dishes (data_source=DEMO_CATALOGUE) to {output_path}")
    return df


if __name__ == "__main__":
    seed_catalogue()
