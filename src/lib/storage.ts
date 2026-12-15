import { del, get as getBlob, list as listBlobs, put } from "@vercel/blob";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getActiveStorageProvider,
  getSupabaseConfig,
  getVercelBlobConfig,
  type StorageProvider,
  type VercelBlobConfig,
} from "@/lib/env";
import { createSignedMediaPath } from "@/lib/signed-media";

export class StorageConfigurationError extends Error {
  constructor(message = "Private object storage is not configured.") {
    super(message);
    this.name = "StorageConfigurationError";
  }
}

function toBlobAuthOptions(cfg: VercelBlobConfig): {
  storeId?: string;
  token?: string;
} {
  return cfg.mode === "oidc" ? { storeId: cfg.storeId } : { token: cfg.token };
}

let cachedSupabaseClient: SupabaseClient | null = null;
let supabaseBucketEnsured = false;

function getSupabaseStorageClient(): { client: SupabaseClient; bucket: string } {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new StorageConfigurationError(
      "Missing Vercel Blob (BLOB_STORE_ID / BLOB_READ_WRITE_TOKEN) configuration."
    );
  }

  if (!cachedSupabaseClient) {
    cachedSupabaseClient = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return { client: cachedSupabaseClient, bucket: cfg.bucket };
}

async function ensureSupabasePrivateBucket(): Promise<{
  client: SupabaseClient;
  bucket: string;
}> {
  const { client, bucket } = getSupabaseStorageClient();

  if (supabaseBucketEnsured) {
    return { client, bucket };
  }

  const { data: existing, error: getErr } = await client.storage.getBucket(
    bucket
  );

  if (!getErr && existing) {
    if (existing.public) {
      await client.storage.updateBucket(bucket, {
        public: false,
        fileSizeLimit: 4 * 1024 * 1024,
      });
    }
    supabaseBucketEnsured = true;
    return { client, bucket };
  }

  const { error: createErr } = await client.storage.createBucket(bucket, {
    public: false,
    fileSizeLimit: 4 * 1024 * 1024,
  });

  if (
    createErr &&
    !createErr.message.toLowerCase().includes("already exists")
  ) {
    throw new Error(
      `Failed to provision private storage bucket "${bucket}": ${createErr.message}`
    );
  }

  supabaseBucketEnsured = true;
  return { client, bucket };
}

/**
 * Uploads binary buffer directly to Private Object Storage.
 * Security Invariant #3: Never writes uploaded files to local filesystem.
 * Supports Vercel Blob Private Store via OIDC (BLOB_STORE_ID) or token
 * (BLOB_READ_WRITE_TOKEN), plus optional Supabase Private Bucket fallback.
 */
export async function uploadPrivateObject(params: {
  storagePath: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const provider = getActiveStorageProvider();

  if (provider === "vercel-blob") {
    const blobCfg = getVercelBlobConfig()!;
    await put(params.storagePath, params.buffer, {
      access: "private",
      contentType: params.contentType,
      addRandomSuffix: false,
      ...toBlobAuthOptions(blobCfg),
    });
    return params.storagePath;
  }

  if (provider === "supabase") {
    const { client, bucket } = await ensureSupabasePrivateBucket();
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

  throw new StorageConfigurationError(
    "Private storage belum dikonfigurasi. Hubungkan Vercel Blob (Private) di dashboard Vercel."
  );
}

/**
 * Generates a short-lived Signed URL for an object in Private storage.
 * - For Vercel Blob Private: issues a short-lived HMAC-SHA256 signed URL served
 *   through /api/media/signed (with admin re-verification for proof images).
 * - For Supabase Storage: issues a native short-lived Supabase Signed URL.
 */
export async function createSignedObjectUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!storagePath) {
    return null;
  }

  const provider = getActiveStorageProvider();
  const clampedTtl = Math.min(Math.max(expiresInSeconds, 30), 900);

  if (provider === "vercel-blob") {
    return createSignedMediaPath({
      storagePath,
      expiresInSeconds: clampedTtl,
    });
  }

  if (provider === "supabase") {
    const { client, bucket } = await ensureSupabasePrivateBucket();
    const { data, error } = await client.storage
      .from(bucket)
      .createSignedUrl(storagePath, clampedTtl);

    if (error || !data?.signedUrl) {
      return null;
    }

    return data.signedUrl;
  }

  return null;
}

/**
 * Streams a Private Vercel Blob object on the server for /api/media/signed.
 */
export async function readPrivateBlobStream(storagePath: string): Promise<{
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  size: number;
} | null> {
  const blobCfg = getVercelBlobConfig();
  if (!blobCfg) {
    return null;
  }

  const result = await getBlob(storagePath, {
    access: "private",
    ...toBlobAuthOptions(blobCfg),
  });

  if (!result || result.statusCode !== 200 || !result.stream) {
    return null;
  }

  return {
    stream: result.stream,
    contentType: result.blob.contentType || "application/octet-stream",
    size: result.blob.size,
  };
}

/**
 * Provider-agnostic private object stream reader (used for server-verified
 * digital product delivery downloads once status === 'APPROVED').
 */
export async function readPrivateObjectStream(storagePath: string): Promise<{
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  size: number;
} | null> {
  const provider = getActiveStorageProvider();

  if (provider === "vercel-blob") {
    return readPrivateBlobStream(storagePath);
  }

  if (provider === "supabase") {
    const { client, bucket } = await ensureSupabasePrivateBucket();
    const { data, error } = await client.storage
      .from(bucket)
      .download(storagePath);
    if (error || !data) {
      return null;
    }
    return {
      stream: data.stream() as ReadableStream<Uint8Array>,
      contentType: data.type || "application/octet-stream",
      size: data.size,
    };
  }

  return null;
}

/**
 * Removes an object from Private storage (rollback on failed atomic DB tx
 * or when deleting/replacing QRIS assets).
 */
export async function deletePrivateObject(storagePath: string): Promise<void> {
  if (!storagePath) return;
  const provider = getActiveStorageProvider();

  try {
    if (provider === "vercel-blob") {
      const blobCfg = getVercelBlobConfig();
      if (blobCfg) {
        await del(storagePath, toBlobAuthOptions(blobCfg));
      }
      return;
    }

    if (provider === "supabase") {
      const { client, bucket } = getSupabaseStorageClient();
      await client.storage.from(bucket).remove([storagePath]);
    }
  } catch {
    // Best-effort cleanup
  }
}

export async function checkStorageHealth(): Promise<{
  ok: boolean;
  provider: StorageProvider | null;
  bucket: string;
  error?: string;
}> {
  const provider = getActiveStorageProvider();

  if (provider === "vercel-blob") {
    const blobCfg = getVercelBlobConfig()!;
    try {
      await listBlobs({ limit: 1, ...toBlobAuthOptions(blobCfg) });
      return {
        ok: true,
        provider: "vercel-blob",
        bucket:
          blobCfg.mode === "oidc"
            ? "Vercel Blob Private (OIDC)"
            : "Vercel Blob Private (Token)",
      };
    } catch (err) {
      return {
        ok: false,
        provider: "vercel-blob",
        bucket: "Vercel Blob (Private)",
        error:
          err instanceof Error ? err.message : "Vercel Blob tidak terjangkau",
      };
    }
  }

  if (provider === "supabase") {
    const cfg = getSupabaseConfig()!;
    try {
      await ensureSupabasePrivateBucket();
      return {
        ok: true,
        provider: "supabase",
        bucket: cfg.bucket,
      };
    } catch (err) {
      return {
        ok: false,
        provider: "supabase",
        bucket: cfg.bucket,
        error: err instanceof Error ? err.message : "Storage unreachable",
      };
    }
  }

  return {
    ok: false,
    provider: null,
    bucket: "Vercel Blob (Private)",
    error: "Belum dikonfigurasi (hubungkan Vercel Blob Private)",
  };
}
