import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const paymentMethodCategoryEnum = pgEnum("payment_method_category", [
  "QRIS",
  "BANK",
  "EWALLET",
]);

export const paymentLinkStatusEnum = pgEnum("payment_link_status", [
  "PENDING",
  "VERIFYING",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
]);

export const themeIdEnum = pgEnum("theme_id", [
  "swiss",
  "editorial",
  "nordic",
  "matcha",
  "mono",
]);

export const themeModeEnum = pgEnum("theme_mode", ["LIGHT", "DARK"]);

export type PaymentMethodCategory =
  (typeof paymentMethodCategoryEnum.enumValues)[number];
export type PaymentLinkStatus =
  (typeof paymentLinkStatusEnum.enumValues)[number];
export type ThemeId = (typeof themeIdEnum.enumValues)[number];
export type ThemeMode = (typeof themeModeEnum.enumValues)[number];

export interface CustomManualMethod {
  id: string;
  category: "BANK" | "EWALLET";
  providerName: string;
  accountNumber: string;
  accountName: string;
}

export interface MethodSnapshot {
  methodId: string;
  source: "MASTER" | "CUSTOM_MANUAL";
  category: PaymentMethodCategory;
  providerName: string;
  accountNumber: string | null;
  accountName: string | null;
  qrisStoragePath: string | null;
  capturedAt: string;
}

export interface DeliveryFileMetadata {
  storagePath: string;
  fileName: string;
  contentType: string;
  size: number;
}

export interface GeneratorDefaults {
  productName: string;
  productType: string;
  description: string;
  price: number | null;
  durationMinutes: number;
  tnc: string;
  deliveryContent: string;
  allowedMethodIds: string[];
  customManualMethods: Array<{
    category: "BANK" | "EWALLET";
    providerName: string;
    accountNumber: string;
    accountName: string;
  }>;
}

export const paymentMethods = pgTable("payment_methods", {
  id: uuid("id").defaultRandom().primaryKey(),
  category: paymentMethodCategoryEnum("category").notNull(),
  providerName: varchar("provider_name", { length: 120 }).notNull(),
  accountNumber: varchar("account_number", { length: 120 }),
  accountName: varchar("account_name", { length: 160 }),
  qrisImageUrl: text("qris_image_url"),
  isMaintenance: boolean("is_maintenance").notNull().default(false),
  maintenanceNote: text("maintenance_note"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const paymentLinks = pgTable(
  "payment_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    token: varchar("token", { length: 64 }).notNull().unique(),
    productName: varchar("product_name", { length: 180 }).notNull(),
    productType: varchar("product_type", { length: 100 }).notNull(),
    description: text("description").notNull(),
    price: integer("price").notNull(),
    tnc: text("tnc").notNull(),
    deliveryContent: text("delivery_content").notNull(),
    deliveryFile: jsonb("delivery_file").$type<DeliveryFileMetadata | null>(),
    allowedMethodIds: jsonb("allowed_method_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    customManualMethods: jsonb("custom_manual_methods").$type<
      CustomManualMethod[] | null
    >(),
    status: paymentLinkStatusEnum("status").notNull().default("PENDING"),
    allowReupload: boolean("allow_reupload").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payment_links_token_idx").on(table.token),
    index("payment_links_status_idx").on(table.status),
    index("payment_links_created_at_idx").on(table.createdAt),
  ]
);

export const paymentProofs = pgTable(
  "payment_proofs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentLinkId: uuid("payment_link_id")
      .notNull()
      .references(() => paymentLinks.id, { onDelete: "cascade" }),
    selectedMethodSnapshot: jsonb("selected_method_snapshot")
      .$type<MethodSnapshot>()
      .notNull(),
    storagePath: text("storage_path").notNull(),
    senderNote: text("sender_note"),
    buyerNote: text("buyer_note"),
    adminNote: text("admin_note"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (table) => [
    index("payment_proofs_link_id_idx").on(table.paymentLinkId),
    index("payment_proofs_uploaded_at_idx").on(table.uploadedAt),
  ]
);

export const storeSettings = pgTable("store_settings", {
  id: varchar("id", { length: 32 }).primaryKey().default("default"),
  storeName: varchar("store_name", { length: 120 })
    .notNull()
    .default("PayLink Studio"),
  storeTagline: varchar("store_tagline", { length: 240 }),
  supportContact: varchar("support_contact", { length: 240 }),
  themeId: themeIdEnum("theme_id").notNull().default("swiss"),
  themeMode: themeModeEnum("theme_mode").notNull().default("LIGHT"),
  generatorDefaults: jsonb("generator_defaults").$type<GeneratorDefaults | null>(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const paymentLinksRelations = relations(paymentLinks, ({ many }) => ({
  proofs: many(paymentProofs),
}));

export const paymentProofsRelations = relations(paymentProofs, ({ one }) => ({
  paymentLink: one(paymentLinks, {
    fields: [paymentProofs.paymentLinkId],
    references: [paymentLinks.id],
  }),
}));

export type PaymentMethodRecord = typeof paymentMethods.$inferSelect;
export type NewPaymentMethodRecord = typeof paymentMethods.$inferInsert;
export type PaymentLinkRecord = typeof paymentLinks.$inferSelect;
export type NewPaymentLinkRecord = typeof paymentLinks.$inferInsert;
export type PaymentProofRecord = typeof paymentProofs.$inferSelect;
export type NewPaymentProofRecord = typeof paymentProofs.$inferInsert;
export type StoreSettingsRecord = typeof storeSettings.$inferSelect;
