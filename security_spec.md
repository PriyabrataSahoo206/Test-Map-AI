# TasteMap AI Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner Isolation**: `taste_profiles/{uid}`, `feedback_logs/{logId}`, and `saved_dishes/{saveId}` may only be read, queried, created, updated, or deleted by the authenticated owner (`request.auth.uid == uid`).
2. **Catalogue Integrity**: `restaurants/{restaurantId}` and `dishes/{dishId}` always declare `data_source == "DEMO_CATALOGUE"` and valid `confidence_flag in ["VERIFIED", "ESTIMATED"]`. Non-admin users can never mutate or delete existing catalogue items.
3. **Strict Timestamps**: Every `create` verifies `created_at == request.time` (or `updated_at == request.time` for catalogue items), and every `update` verifies `updated_at == request.time` and preserves immutable `created_at` and `uid`.
4. **Bounded Sensory Vectors**: Every 6D palate/taste vector enforces numeric values in `[1, 10]` on all six axes (`spice`, `sour`, `sweet`, `salt`, `richness`, `texture`).
5. **Bounded Arrays**: Ingredient, allergen, and meal type lists are capped at `<= 25` entries with element type check on index 0 when non-empty.
6. **Zero Shadow Fields**: All creates check `hasAll(...) && hasOnly(...)`; all updates check `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. Reading another student's `taste_profiles/other_uid`.
2. Listing `taste_profiles` collection without restriction.
3. Creating a `taste_profiles/{uid}` document with mismatched `uid` field.
4. Injecting a shadow field (`isAdmin: true`) into `taste_profiles/{uid}` on create or update.
5. Submitting out-of-range palate value (`spice: 99`) in `taste_profiles/{uid}`.
6. Spoofing `created_at` with a client timestamp in `feedback_logs/{logId}`.
7. Listing `feedback_logs` without `where('uid', '==', auth.uid)`.
8. Updating an immutable `feedback_logs/{logId}` record.
9. Creating a `dish` with `data_source: "SWIGGY_LIVE"` instead of `"DEMO_CATALOGUE"`.
10. Updating or deleting an existing `dishes/{dishId}` document as a non-admin student.
11. Injecting an invalid document ID containing spaces or > 128 chars.
12. Accessing `admins/{uid}` as a non-owner or writing to `admins/{uid}` from the client SDK.
