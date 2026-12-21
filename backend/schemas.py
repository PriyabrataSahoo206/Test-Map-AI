"""Strict Pydantic v2 request/response validation schemas for TasteMap AI."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, EmailStr, Field

DietaryRestriction = Literal["veg", "vegan", "eggetarian", "jain", "gluten_free"]
DietaryType = Literal["veg", "egg", "non_veg", "vegan"]
MealType = Literal["breakfast", "lunch", "snack", "dinner", "late_night"]
FeedbackAction = Literal["matches", "too_spicy", "too_oily", "not_familiar", "save", "not_for_me"]
DataConfidence = Literal["verified", "estimated"]


class TasteVectorSchema(BaseModel):
    spice: float = Field(ge=0.0, le=1.0)
    sourness: float = Field(ge=0.0, le=1.0)
    sweetness: float = Field(ge=0.0, le=1.0)
    saltiness: float = Field(ge=0.0, le=1.0)
    richness: float = Field(ge=0.0, le=1.0)
    texture: float = Field(ge=0.0, le=1.0)


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    fullName: str = Field(min_length=2, max_length=100)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ClaimAdminRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    fullName: str | None = Field(default=None, min_length=2, max_length=100)
    passcode: str | None = Field(default=None, max_length=128)


class UpdateProfileRequest(BaseModel):
    fullName: str | None = Field(default=None, min_length=2, max_length=100)
    tasteVector: TasteVectorSchema | None = None
    preferredIngredients: list[str] | None = Field(default=None, max_length=30)
    excludedIngredients: list[str] | None = Field(default=None, max_length=30)
    allergensToAvoid: list[str] | None = Field(default=None, max_length=20)
    dietaryRestrictions: list[DietaryRestriction] | None = Field(default=None, max_length=5)
    defaultBudget: int | None = Field(default=None, ge=40, le=2500)
    homeRegion: str | None = Field(default=None, max_length=80)
    preferredAreas: list[str] | None = Field(default=None, max_length=10)


class RecommendRequest(BaseModel):
    area: str = Field(default="", max_length=80)
    budgetCeiling: int | None = Field(default=None, ge=40, le=5000)
    mealType: Literal["", "breakfast", "lunch", "snack", "dinner", "late_night"] = ""
    dietaryOverride: Literal["", "veg", "vegan", "eggetarian", "jain", "gluten_free"] = ""
    query: str = Field(default="", max_length=240)
    limit: int = Field(default=5, ge=1, le=15)


class FeedbackRequest(BaseModel):
    dishId: int = Field(gt=0)
    action: FeedbackAction
    note: str | None = Field(default=None, max_length=240)


class CreateDishRequest(BaseModel):
    restaurantId: int = Field(gt=0)
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(min_length=8, max_length=400)
    cuisineRegion: str = Field(min_length=2, max_length=60)
    mealTypes: list[MealType] = Field(min_length=1)
    dietaryType: DietaryType
    isJainFriendly: bool = False
    isGlutenFree: bool = False
    ingredients: list[str] = Field(min_length=1, max_length=25)
    allergens: list[str] = Field(default_factory=list, max_length=15)
    tasteVector: TasteVectorSchema
    price: int = Field(ge=10, le=2500)
    prepMinutes: int = Field(default=20, ge=5, le=120)
    isAvailable: bool = True
    dataConfidence: DataConfidence = "estimated"


class UpdateDishRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, min_length=8, max_length=400)
    cuisineRegion: str | None = Field(default=None, min_length=2, max_length=60)
    mealTypes: list[MealType] | None = None
    dietaryType: DietaryType | None = None
    isJainFriendly: bool | None = None
    isGlutenFree: bool | None = None
    ingredients: list[str] | None = None
    allergens: list[str] | None = None
    tasteVector: TasteVectorSchema | None = None
    price: int | None = Field(default=None, ge=10, le=2500)
    prepMinutes: int | None = Field(default=None, ge=5, le=120)
    isAvailable: bool | None = None
    dataConfidence: DataConfidence | None = None


class IntentOverrideSchema(BaseModel):
    budgetCeiling: int | None = Field(default=None, ge=40, le=5000)
    area: str | None = Field(default=None, max_length=80)
    mealType: MealType | None = None
    dietaryOverride: DietaryRestriction | None = None
    flavorHints: dict[str, float] = Field(default_factory=dict)
