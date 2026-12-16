#!/usr/bin/env node
import postgres from "postgres";

const isOptional = process.argv.includes("--optional");

const databaseUrl =
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.POSTGRES_URL ||
  "";

if (!databaseUrl) {
  if (isOptional) {
    console.log(
      "[db:bootstrap] No PostgreSQL URL detected in environment — skipping auto-bootstrap."
    );
    process.exit(0);
  }
  console.error(
    "[db:bootstrap] Missing DATABASE_URL / POSTGRES_URL environment variable."
  );
  process.exit(1);
}

const isLocalhost =
  databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");

const sql = postgres(databaseUrl, {
  max: 1,
  prepare: false,
  ssl: isLocalhost ? false : "require",
  connect_timeout: 15,
});

const statements = [
  `DO $$ BEGIN
    CREATE TYPE payment_method_category AS ENUM ('QRIS', 'BANK', 'EWALLET');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  `DO $$ BEGIN
    CREATE TYPE payment_link_status AS ENUM ('PENDING', 'VERIFYING', 'APPROVED', 'REJECTED', 'EXPIRED');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  `DO $$ BEGIN
    CREATE TYPE theme_id AS ENUM ('swiss', 'editorial', 'nordic', 'matcha', 'mono');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  `DO $$ BEGIN
    CREATE TYPE theme_mode AS ENUM ('LIGHT', 'DARK');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  `CREATE TABLE IF NOT EXISTS payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category payment_method_category NOT NULL,
    provider_name VARCHAR(120) NOT NULL,
    account_number VARCHAR(120),
    account_name VARCHAR(160),
    qris_image_url TEXT,
    is_maintenance BOOLEAN NOT NULL DEFAULT FALSE,
    maintenance_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS payment_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token VARCHAR(64) NOT NULL UNIQUE,
    product_name VARCHAR(180) NOT NULL,
    product_type VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    price INTEGER NOT NULL CHECK (price > 0),
    tnc TEXT NOT NULL,
    delivery_content TEXT NOT NULL,
    delivery_file JSONB,
    allowed_method_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    custom_manual_methods JSONB,
    status payment_link_status NOT NULL DEFAULT 'PENDING',
    allow_reupload BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `ALTER TABLE payment_links ADD COLUMN IF NOT EXISTS delivery_file JSONB;`,

  `CREATE INDEX IF NOT EXISTS payment_links_token_idx ON payment_links (token);`,
  `CREATE INDEX IF NOT EXISTS payment_links_status_idx ON payment_links (status);`,
  `CREATE INDEX IF NOT EXISTS payment_links_created_at_idx ON payment_links (created_at DESC);`,

  `CREATE TABLE IF NOT EXISTS payment_proofs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_link_id UUID NOT NULL REFERENCES payment_links(id) ON DELETE CASCADE,
    selected_method_snapshot JSONB NOT NULL,
    storage_path TEXT NOT NULL,
    sender_note TEXT,
    buyer_note TEXT,
    admin_note TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ
  );`,

  `ALTER TABLE payment_proofs ADD COLUMN IF NOT EXISTS buyer_note TEXT;`,

  `CREATE INDEX IF NOT EXISTS payment_proofs_link_id_idx ON payment_proofs (payment_link_id);`,
  `CREATE INDEX IF NOT EXISTS payment_proofs_uploaded_at_idx ON payment_proofs (uploaded_at DESC);`,

  `CREATE TABLE IF NOT EXISTS store_settings (
    id VARCHAR(32) PRIMARY KEY DEFAULT 'default',
    store_name VARCHAR(120) NOT NULL DEFAULT 'PayLink Studio',
    store_tagline VARCHAR(240),
    support_contact VARCHAR(240),
    theme_id theme_id NOT NULL DEFAULT 'swiss',
    theme_mode theme_mode NOT NULL DEFAULT 'LIGHT',
    generator_defaults JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS generator_defaults JSONB;`,

  `INSERT INTO store_settings (id, store_name, store_tagline, theme_id, theme_mode)
   VALUES ('default', 'PayLink Studio', 'Checkout aman dan cepat untuk setiap pesanan Anda.', 'swiss', 'LIGHT')
   ON CONFLICT (id) DO NOTHING;`,
];

try {
  console.log("[db:bootstrap] Ensuring PostgreSQL schema & default store settings...");
  for (const stmt of statements) {
    await sql.unsafe(stmt);
  }
  console.log("[db:bootstrap] Schema and default settings verified.");
} catch (error) {
  console.error("[db:bootstrap] Failed to bootstrap database:", error);
  if (!isOptional) {
    process.exitCode = 1;
  } else {
    console.warn(
      "[db:bootstrap] Continuing build because --optional flag is active."
    );
  }
} finally {
  await sql.end({ timeout: 5 });
}
