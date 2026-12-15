import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/env";

export class StorageConfigurationError extends Error {
  constructor(message = "Private object storage is not configured.") {
    super(message);
    this.name = "StorageConfigurationError";
  }
}

let cachedClient: SupabaseClient | null = null;
let bucketEnsured = false;

function getStorageClient(): { client: SupabaseClient; bucket: string } {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new StorageConfigurationError(
      "Missing SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  if (!cachedClient) {
    cachedClient = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return { client: cachedClient, bucket: cfg.bucket };
}

/**
 * Ensures the Private bucket exists automatically on first use (zero manual setup).
 * Strictly enforces public: false.
 */
async function ensurePrivateBucketExists(): Promise<{
  client: SupabaseClient;
  bucket: string;
}> {
  const { client, bucket } = getStorageClient();

  if (bucketEnsured) {
    return { client, bucket };
  }

  const { data: existing, error: getErr } = await client.storage.getBucket(
    bucket
  );

  if (!getErr && existing) {
    if (existing.public) {
      await client.storage.updateBucket(bucket, {
        public: false,
        fileSizeLimit: 3 * 1024 * 1024,
        allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
      });
    }
    bucketEnsured = true;
    return { client, bucket };
  }

  const { error: createErr } = await client.storage.createBucket(bucket, {
    public: false,
    fileSizeLimit: 3 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  });

  if (
    createErr &&
    !createErr.message.toLowerCase().includes("already exists")
  ) {
    throw new Error(
      `Failed to provision private storage bucket "${bucket}": ${createErr.message}`
    );
  }

  bucketEnsured = true;
  return { client, bucket };
}

/**
 * Uploads binary buffer directly to Private Object Storage.
 * Security Invariant #3: Never writes uploaded files to local filesystem.
 */
export async function uploadPrivateObject(params: {
  storagePath: string;
  buffer: Buffer;
  contentType: "image/jpeg" | "image/png" | "image/webp";
}): Promise<string> {
  const { client, bucket } = await ensurePrivateBucketExists();

  const { error } = await client.storage
    .from(bucket)
    .upload(params.storagePath, params.buffer, {
      contentType: params.contentType,
      upsert: false,
      cacheControl: "3600",
    });

  if (error) {
    throw new Error(`Private storage upload failed: ${error.message}`);
  }

  return params.storagePath;
}

/**
 * Generates a short-lived Signed URL for an object in the Private bucket.
 */
export async function createSignedObjectUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!storagePath) {
    return null;
  }

  const { client, bucket } = await ensurePrivateBucketExists();
  const clampedTtl = Math.min(Math.max(expiresInSeconds, 30), 900);

  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUrl(storagePath, clampedTtl);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

/**
 * Removes an object from Private storage (used for rollback on failed atomic DB tx
 * or when replacing/deleting QRIS assets).
 */
export async function deletePrivateObject(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    const { client, bucket } = getStorageClient();
    await client.storage.from(bucket).remove([storagePath]);
  } catch {
    // Best-effort cleanup
  }
}

export async function checkStorageHealth(): Promise<{
  ok: boolean;
  bucket: string;
  error?: string;
}> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return {
      ok: false,
      bucket: process.env.STORAGE_BUCKET_NAME || "payment-private",
      error: "Not configured",
    };
  }
  try {
    await ensurePrivateBucketExists();
    return { ok: true, bucket: cfg.bucket };
  } catch (err) {
    return {
      ok: false,
      bucket: cfg.bucket,
      error: err instanceof Error ? err.message : "Storage unreachable",
    };
  }
}
