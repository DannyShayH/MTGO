import { model } from "@medusajs/framework/utils"

// The models reference each other, so they share one file: separate files
// would form an import cycle, which the architecture rules forbid.

const Restaurant = model
  .define("restaurant", {
    id: model.id({ prefix: "res" }).primaryKey(),
    name: model.text().searchable(),
    address_street: model.text(),
    address_postal_code: model.text().searchable(),
    address_city: model.text(),
    contact_phone: model.text(),
    contact_email: model.text(),
    is_active: model.boolean().default(false),
    is_open: model.boolean().default(false),
    cover_revision: model.number().default(1),
    opening_hours_revision: model.number().default(0),
    /** Boundaries at or before this time were settled by a save that left a change by hand in force (#275). */
    opening_hours_settled_at: model.dateTime().nullable(),
    opening_hours_periods: model.hasMany(() => OpeningHoursPeriod, {
      mappedBy: "restaurant",
    }),
    /** Codes from the fixed cuisine list (#279), in its order; none by default. */
    cuisines: model.array().default([]),
    /** Plain-text descriptions Customers read under the name (#284), each at most 160 characters. */
    description_da: model.text().nullable(),
    description_en: model.text().nullable(),
    pickup_address_key: model.text(),
    delivery_area_postal_codes: model.hasMany(() => DeliveryAreaPostalCode, {
      mappedBy: "restaurant",
    }),
    commercial_terms_agreements: model.hasMany(() => CommercialTermsAgreement, {
      mappedBy: "restaurant",
    }),
    staff: model.hasMany(() => RestaurantStaff, {
      mappedBy: "restaurant",
    }),
    menu_categories: model.hasMany(() => MenuCategory, {
      mappedBy: "restaurant",
    }),
    history_entries: model.hasMany(() => RestaurantHistoryEntry, {
      mappedBy: "restaurant",
    }),
  })
  .indexes([{ on: ["pickup_address_key"] }])
  .checks([
    {
      name: "restaurant_description_da_length",
      expression: "char_length(description_da) <= 160",
    },
    {
      name: "restaurant_description_en_length",
      expression: "char_length(description_en) <= 160",
    },
  ])

export const OpeningHoursPeriod = model
  .define("opening_hours_period", {
    id: model.id({ prefix: "ohp" }).primaryKey(),
    weekday: model.number(),
    opens_at: model.number(),
    closes_at: model.number(),
    restaurant: model.belongsTo(() => Restaurant, {
      mappedBy: "opening_hours_periods",
    }),
  })
  .indexes([{ on: ["restaurant_id"] }])

export const DeliveryAreaPostalCode = model
  .define("delivery_area_postal_code", {
    id: model.id({ prefix: "dapc" }).primaryKey(),
    postal_code: model.text(),
    restaurant: model.belongsTo(() => Restaurant, {
      mappedBy: "delivery_area_postal_codes",
    }),
  })
  .indexes([{ on: ["restaurant_id", "postal_code"], unique: true }])

/** At most one current agreement per Restaurant; removed agreements stay soft-deleted (ADR-0014). */
export const CommercialTermsAgreement = model
  .define("commercial_terms_agreement", {
    id: model.id({ prefix: "cta" }).primaryKey(),
    terms_version: model.enum(["common_mvp_v1"]),
    agreed_at: model.dateTime(),
    recorded_by: model.text(),
    restaurant: model.belongsTo(() => Restaurant, {
      mappedBy: "commercial_terms_agreements",
    }),
  })
  .indexes([{ on: ["restaurant_id"], unique: true }])

/**
 * A person who may operate one Restaurant. Revoked staff stay on record as
 * former staff (ADR-0008, ADR-0014), so an email is unique only among pending
 * and authorized staff.
 */
export const RestaurantStaff = model
  .define("restaurant_staff", {
    id: model.id({ prefix: "rstf" }).primaryKey(),
    name: model.text(),
    email: model.text(),
    status: model.enum(["pending", "authorized", "revoked"]),
    invited_by: model.text().nullable(),
    accepted_at: model.dateTime().nullable(),
    revoked_at: model.dateTime().nullable(),
    revoked_by: model.text().nullable(),
    restaurant: model.belongsTo(() => Restaurant, { mappedBy: "staff" }),
    invitation: model
      .hasOne(() => StaffInvitation, { mappedBy: "staff" })
      .nullable(),
  })
  .cascades({ delete: ["invitation"] })
  .indexes([
    { on: ["email"], unique: true, where: "status != 'revoked'" },
    { on: ["restaurant_id"] },
  ])

/**
 * The current invite token of one pending staff member, as in Medusa's admin
 * invite pattern. Resending replaces the token; cancelling deletes the
 * invitation with its pending staff member.
 */
export const StaffInvitation = model
  .define("staff_invitation", {
    id: model.id({ prefix: "rsinv" }).primaryKey(),
    token: model.text(),
    expires_at: model.dateTime(),
    staff: model.belongsTo(() => RestaurantStaff, { mappedBy: "invitation" }),
  })
  .indexes([{ on: ["staff_id"], unique: true }])

/**
 * One change of participation, opening or description, append-only (ADR-0014). The actor's
 * name is a snapshot, so history keeps it when the person later changes or
 * leaves. Billing derives active Copenhagen days from these entries (ADR-0006).
 */
export const RestaurantHistoryEntry = model
  .define("restaurant_history_entry", {
    id: model.id({ prefix: "rshe" }).primaryKey(),
    kind: model.enum([
      "activated",
      "deactivated",
      "opened",
      "closed",
      "description_changed",
    ]),
    occurred_at: model.dateTime(),
    actor_type: model.enum(["user", "restaurant_staff", "opening_hours"]),
    actor_id: model.text(),
    actor_name: model.text(),
    reason: model.text().nullable(),
    restaurant: model.belongsTo(() => Restaurant, {
      mappedBy: "history_entries",
    }),
  })
  .indexes([{ on: ["restaurant_id", "occurred_at"] }])

/** Bilingual publication, revision and successful-change history share one atomic row write. */
export const MenuCategory = model
  .define("menu_category", {
    id: model.id({ prefix: "mcat" }).primaryKey(),
    name_da: model.text(),
    name_en: model.text(),
    revision: model.number().default(1),
    position: model.number().default(0),
    request_id: model.text(),
    creation_name: model.json(),
    is_removed: model.boolean().default(false),
    history: model.json(),
    dishes: model.hasMany(() => MenuDish, { mappedBy: "category" }),
    restaurant: model.belongsTo(() => Restaurant, {
      mappedBy: "menu_categories",
    }),
  })
  .indexes([{ on: ["restaurant_id", "request_id"], unique: true }])

/**
 * The Restaurant-owned state of one dish, kept apart from the native product
 * it is linked to: the bilingual publication, the manual sold-out switch, the
 * place within its category and the revision of the published version.
 */
export const MenuDish = model.define("menu_dish", {
  id: model.id({ prefix: "mdsh" }).primaryKey(),
  name_da: model.text(),
  name_en: model.text(),
  description_da: model.text().nullable(),
  description_en: model.text().nullable(),
  is_sold_out: model.boolean().default(false),
  position: model.number().default(0),
  category: model
    .belongsTo(() => MenuCategory, { mappedBy: "dishes" })
    .nullable(),
  revision: model.number().default(1),
  publication_committed: model.boolean().default(true),
  published_price: model.text().nullable(),
  allergen_declaration: model.json().nullable(),
  food_label_declaration: model.json().nullable(),
  successful_change: model.json().nullable(),
  availability_history: model.json().nullable(),
})

/** One published, processed image per owned resource. File Module has no registry. */
export const PhotoAttachment = model
  .define("photo_attachment", {
    id: model.id({ prefix: "phat" }).primaryKey(),
    restaurant_id: model.text(),
    kind: model.enum(["dish", "cover"]),
    resource_id: model.text(),
    file_id: model.text(),
    url: model.text(),
    size_bytes: model.number(),
    request_id: model.text(),
    actor_id: model.text(),
    occurred_at: model.dateTime(),
  })
  .indexes([
    { on: ["kind", "resource_id"], unique: true },
    { on: ["restaurant_id", "request_id"], unique: true },
    { on: ["restaurant_id"] },
  ])

/** Provider keys pending upload or deletion remain durable across restarts. */
export const PhotoFile = model.define("photo_file", {
  id: model.id({ prefix: "phfl" }).primaryKey(),
  restaurant_id: model.text(),
  file_id: model.text().unique(),
  state: model.enum(["pending", "cleanup"]),
})

/** Successful photo changes also provide durable retry and rate-limit history. */
export const PhotoChange = model
  .define("photo_change", {
    id: model.id({ prefix: "phch" }).primaryKey(),
    restaurant_id: model.text(),
    resource_id: model.text(),
    kind: model.enum(["dish", "cover"]),
    action: model.enum(["attach", "remove"]),
    request_id: model.text(),
    actor_id: model.text(),
    occurred_at: model.dateTime(),
    revision: model.number(),
  })
  .indexes([{ on: ["restaurant_id", "request_id"], unique: true }])

/** Durable creation intent survives compensation and process interruption. */
export const MenuDishCreation = model
  .define("menu_dish_creation", {
    id: model.id({ prefix: "mdcr" }).primaryKey(),
    restaurant_id: model.text(),
    request_id: model.text(),
    input: model.json(),
    actor_id: model.text(),
    actor_name: model.text(),
  })
  .indexes([{ on: ["restaurant_id", "request_id"], unique: true }])

export default Restaurant
