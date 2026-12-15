/**
 * Centralized environment variable resolution with automatic detection of
 * Vercel, Supabase, Neon, and Upstash integration aliases.
 * Never logs or exposes secret values.
 */

export function getDatabaseUrl(): string | null {
  const url =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    "";
  return url.trim() ? url.trim() : null;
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
  redisConfigured: boolean;
  authConfigured: boolean;
  storageBucket: string;
}

export function getIntegrationConfigStatus(): IntegrationHealth {
  const auth = getAdminAuthConfig();
  const storage = getSupabaseConfig();
  return {
    databaseConfigured: Boolean(getDatabaseUrl()),
    storageConfigured: Boolean(storage),
    redisConfigured: Boolean(getUpstashConfig()),
    authConfigured: Boolean(
      auth.sessionSecret &&
        auth.sessionSecret.length >= 16 &&
        (auth.passwordHash || auth.passwordPlain)
    ),
    storageBucket: storage?.bucket ?? (process.env.STORAGE_BUCKET_NAME || "payment-private"),
  };
}
