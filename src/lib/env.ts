/**
 * Centralized environment variable resolution with automatic detection of
 * Vercel Marketplace integrations (Neon Postgres, Vercel Blob Private,
 * Supabase, and Upstash Redis). Never logs or exposes secret values.
 */

export type StorageProvider = "vercel-blob" | "supabase";

export function getDatabaseUrl(): string | null {
  const url =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    "";
  return url.trim() ? url.trim() : null;
}

export type VercelBlobConfig =
  | { mode: "oidc"; storeId: string }
  | { mode: "token"; token: string };

export function getVercelBlobConfig(): VercelBlobConfig | null {
  const storeId = (process.env.BLOB_STORE_ID || "").trim();
  if (storeId) {
    return { mode: "oidc", storeId };
  }
  const token = (process.env.BLOB_READ_WRITE_TOKEN || "").trim();
  if (token) {
    return { mode: "token", token };
  }
  return null;
}

export function getSupabaseConfig(): {
  url: string;
  serviceRoleKey: string;
  bucket: string;
} | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (process.env.STORAGE_BUCKET_NAME || "payment-private").trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return { url, serviceRoleKey, bucket };
}

export function getActiveStorageProvider(): StorageProvider | null {
  if (getVercelBlobConfig()) {
    return "vercel-blob";
  }
  if (getSupabaseConfig()) {
    return "supabase";
  }
  return null;
}

export function getUpstashConfig(): {
  url: string;
  token: string;
} | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ""
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ""
  ).trim();

  if (!url || !token) {
    return null;
  }

  return { url, token };
}

export function getAdminAuthConfig(): {
  username: string;
  passwordPlain: string | null;
  passwordHash: string | null;
  sessionSecret: string | null;
} {
  const username = (process.env.ADMIN_USERNAME || "admin").trim();
  const passwordPlain = (process.env.ADMIN_PASSWORD || "").trim() || null;
  const passwordHash = (process.env.ADMIN_PASSWORD_HASH || "").trim() || null;
  const sessionSecret = (process.env.AUTH_SESSION_SECRET || "").trim() || null;

  return {
    username,
    passwordPlain,
    passwordHash,
    sessionSecret,
  };
}

export interface IntegrationHealth {
  databaseConfigured: boolean;
  storageConfigured: boolean;
  storageProvider: StorageProvider | null;
  redisConfigured: boolean;
  authConfigured: boolean;
  storageBucket: string;
}

export function getIntegrationConfigStatus(): IntegrationHealth {
  const auth = getAdminAuthConfig();
  const provider = getActiveStorageProvider();
  const supabase = getSupabaseConfig();

  return {
    databaseConfigured: Boolean(getDatabaseUrl()),
    storageConfigured: Boolean(provider),
    storageProvider: provider,
    redisConfigured: Boolean(getUpstashConfig()),
    authConfigured: Boolean(
      auth.sessionSecret &&
        auth.sessionSecret.length >= 16 &&
        (auth.passwordHash || auth.passwordPlain)
    ),
    storageBucket:
      provider === "vercel-blob"
        ? "Vercel Blob (Private)"
        : (supabase?.bucket ??
          (process.env.STORAGE_BUCKET_NAME || "payment-private")),
  };
}
