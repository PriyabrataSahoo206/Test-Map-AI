"""Normalized SQLAlchemy ORM models for TasteMap AI (PostgreSQL & SQLite compatible)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    create_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker

from config import Config


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(160), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="student")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    __table_args__ = (CheckConstraint("role IN ('student', 'admin')", name="ck_users_role"),)

    profile: Mapped["TasteProfile"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    feedback_logs: Mapped[list["FeedbackLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    saved_dishes: Mapped[list["SavedDish"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "email": self.email,
            "fullName": self.full_name,
            "role": self.role,
            "createdAt": self.created_at.isoformat(),
        }


class TasteProfile(Base):
    __tablename__ = "taste_profiles"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    taste_vector: Mapped[dict[str, float]] = mapped_column(JSON, nullable=False)
    preferred_ingredients: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    excluded_ingredients: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    allergens_to_avoid: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    dietary_restrictions: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    default_budget: Mapped[int] = mapped_column(Integer, nullable=False, default=200)
    home_region: Mapped[str | None] = mapped_column(String(80), nullable=True)
    preferred_areas: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    user: Mapped[User] = relationship(back_populates="profile")

    def to_dict(self) -> dict[str, Any]:
        return {
            "userId": self.user_id,
            "tasteVector": self.taste_vector,
            "preferredIngredients": self.preferred_ingredients or [],
            "excludedIngredients": self.excluded_ingredients or [],
            "allergensToAvoid": self.allergens_to_avoid or [],
            "dietaryRestrictions": self.dietary_restrictions or [],
            "defaultBudget": self.default_budget,
            "homeRegion": self.home_region,
            "preferredAreas": self.preferred_areas or [],
            "updatedAt": self.updated_at.isoformat(),
        }


class Restaurant(Base):
    __tablename__ = "restaurants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    area: Mapped[str] = mapped_column(String(80), nullable=False)
    cuisine_region: Mapped[str] = mapped_column(String(60), nullable=False)
    address: Mapped[str] = mapped_column(String(240), nullable=False)
    rating: Mapped[float] = mapped_column(Float, nullable=False, default=4.2)

    __table_args__ = (UniqueConstraint("name", "area", name="uq_restaurant_name_area"),)

    dishes: Mapped[list["Dish"]] = relationship(
        back_populates="restaurant", cascade="all, delete-orphan"
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "area": self.area,
            "cuisineRegion": self.cuisine_region,
            "address": self.address,
            "rating": self.rating,
        }


class Dish(Base):
    __tablename__ = "dishes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    restaurant_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False
    )
    area: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    cuisine_region: Mapped[str] = mapped_column(String(60), nullable=False)
    meal_types: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    dietary_type: Mapped[str] = mapped_column(String(16), nullable=False)
    is_jain_friendly: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_gluten_free: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ingredients: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    allergens: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    taste_vector: Mapped[dict[str, float]] = mapped_column(JSON, nullable=False)
    price: Mapped[int] = mapped_column(Integer, nullable=False)
    prep_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    data_confidence: Mapped[str] = mapped_column(String(16), nullable=False, default="verified")
    community_positive_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    community_total_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    __table_args__ = (
        UniqueConstraint("restaurant_id", "name", name="uq_dish_restaurant_name"),
        CheckConstraint("dietary_type IN ('veg', 'egg', 'non_veg', 'vegan')", name="ck_dish_dietary"),
        CheckConstraint("data_confidence IN ('verified', 'estimated')", name="ck_dish_confidence"),
        CheckConstraint("price >= 0", name="ck_dish_price_non_negative"),
        Index("idx_dishes_area_avail_price", "area", "is_available", "price"),
        Index("idx_dishes_dietary", "dietary_type"),
    )

    restaurant: Mapped[Restaurant] = relationship(back_populates="dishes")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "restaurantId": self.restaurant_id,
            "restaurantName": self.restaurant.name if self.restaurant else "",
            "area": self.area,
            "name": self.name,
            "description": self.description,
            "cuisineRegion": self.cuisine_region,
            "mealTypes": self.meal_types or [],
            "dietaryType": self.dietary_type,
            "isJainFriendly": bool(self.is_jain_friendly),
            "isGlutenFree": bool(self.is_gluten_free),
            "ingredients": self.ingredients or [],
            "allergens": self.allergens or [],
            "tasteVector": self.taste_vector,
            "price": self.price,
            "prepMinutes": self.prep_minutes,
            "isAvailable": bool(self.is_available),
            "dataConfidence": self.data_confidence,
            "communityPositiveCount": self.community_positive_count,
            "communityTotalCount": self.community_total_count,
            "updatedAt": self.updated_at.isoformat(),
        }


class FeedbackLog(Base):
    __tablename__ = "feedback_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    dish_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("dishes.id", ondelete="CASCADE"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(24), nullable=False)
    note: Mapped[str | None] = mapped_column(String(240), nullable=True)
    vector_delta: Mapped[dict[str, float]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "action IN ('matches', 'too_spicy', 'too_oily', 'not_familiar', 'save', 'not_for_me')",
            name="ck_feedback_action",
        ),
        Index("idx_feedback_user_created", "user_id", "created_at"),
        Index("idx_feedback_dish", "dish_id"),
    )

    user: Mapped[User] = relationship(back_populates="feedback_logs")
    dish: Mapped[Dish] = relationship()

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "userId": self.user_id,
            "dishId": self.dish_id,
            "dishName": self.dish.name if self.dish else "",
            "restaurantName": self.dish.restaurant.name if self.dish and self.dish.restaurant else "",
            "action": self.action,
            "note": self.note,
            "vectorDelta": self.vector_delta or {},
            "createdAt": self.created_at.isoformat(),
        }


class SavedDish(Base):
    __tablename__ = "saved_dishes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    dish_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("dishes.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "dish_id", name="uq_saved_user_dish"),
        Index("idx_saved_user", "user_id", "created_at"),
    )

    user: Mapped[User] = relationship(back_populates="saved_dishes")
    dish: Mapped[Dish] = relationship()


engine_kwargs: dict[str, Any] = {"future": True, "pool_pre_ping": True}
if Config.DATABASE_URL.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}

engine = create_engine(Config.DATABASE_URL, **engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
