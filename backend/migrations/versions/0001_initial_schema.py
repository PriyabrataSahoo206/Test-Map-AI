"""Initial normalized schema for TasteMap AI.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-19 00:00:00
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("email", sa.String(length=160), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=100), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False, server_default="student"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('student', 'admin')", name="ck_users_role"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "taste_profiles",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("taste_vector", sa.JSON(), nullable=False),
        sa.Column("preferred_ingredients", sa.JSON(), nullable=False),
        sa.Column("excluded_ingredients", sa.JSON(), nullable=False),
        sa.Column("allergens_to_avoid", sa.JSON(), nullable=False),
        sa.Column("dietary_restrictions", sa.JSON(), nullable=False),
        sa.Column("default_budget", sa.Integer(), nullable=False, server_default="200"),
        sa.Column("home_region", sa.String(length=80), nullable=True),
        sa.Column("preferred_areas", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )

    op.create_table(
        "restaurants",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("area", sa.String(length=80), nullable=False),
        sa.Column("cuisine_region", sa.String(length=60), nullable=False),
        sa.Column("address", sa.String(length=240), nullable=False),
        sa.Column("rating", sa.Float(), nullable=False, server_default="4.2"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name", "area", name="uq_restaurant_name_area"),
    )

    op.create_table(
        "dishes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("restaurant_id", sa.Integer(), nullable=False),
        sa.Column("area", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("cuisine_region", sa.String(length=60), nullable=False),
        sa.Column("meal_types", sa.JSON(), nullable=False),
        sa.Column("dietary_type", sa.String(length=16), nullable=False),
        sa.Column("is_jain_friendly", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_gluten_free", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("ingredients", sa.JSON(), nullable=False),
        sa.Column("allergens", sa.JSON(), nullable=False),
        sa.Column("taste_vector", sa.JSON(), nullable=False),
        sa.Column("price", sa.Integer(), nullable=False),
        sa.Column("prep_minutes", sa.Integer(), nullable=False, server_default="20"),
        sa.Column("is_available", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("data_confidence", sa.String(length=16), nullable=False, server_default="verified"),
        sa.Column("community_positive_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("community_total_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("dietary_type IN ('veg', 'egg', 'non_veg', 'vegan')", name="ck_dish_dietary"),
        sa.CheckConstraint("data_confidence IN ('verified', 'estimated')", name="ck_dish_confidence"),
        sa.CheckConstraint("price >= 0", name="ck_dish_price_non_negative"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("restaurant_id", "name", name="uq_dish_restaurant_name"),
    )
    op.create_index("idx_dishes_area_avail_price", "dishes", ["area", "is_available", "price"])
    op.create_index("idx_dishes_dietary", "dishes", ["dietary_type"])

    op.create_table(
        "feedback_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("dish_id", sa.Integer(), nullable=False),
        sa.Column("action", sa.String(length=24), nullable=False),
        sa.Column("note", sa.String(length=240), nullable=True),
        sa.Column("vector_delta", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "action IN ('matches', 'too_spicy', 'too_oily', 'not_familiar', 'save', 'not_for_me')",
            name="ck_feedback_action",
        ),
        sa.ForeignKeyConstraint(["dish_id"], ["dishes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_feedback_user_created", "feedback_logs", ["user_id", "created_at"])
    op.create_index("idx_feedback_dish", "feedback_logs", ["dish_id"])

    op.create_table(
        "saved_dishes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("dish_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["dish_id"], ["dishes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "dish_id", name="uq_saved_user_dish"),
    )
    op.create_index("idx_saved_user", "saved_dishes", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_table("saved_dishes")
    op.drop_table("feedback_logs")
    op.drop_table("dishes")
    op.drop_table("restaurants")
    op.drop_table("taste_profiles")
    op.drop_table("users")
