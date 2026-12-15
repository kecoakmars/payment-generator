import crypto from "node:crypto";

export type MediaPurpose = "proof" | "qris";

const SAFE_STORAGE_PATH_REGEX = /^(proofs|qris)\/[A-Za-z0-9._/-]+$/;

function getSigningSecret(): string {
  const secret = (process.env.AUTH_SESSION_SECRET || "").trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SESSION_SECRET (min 16 chars) is required to sign private media URLs."
    );
  }
  return secret;
}

export function isValidStoragePathForPurpose(
  storagePath: string,
  purpose: MediaPurpose
): boolean {
  if (!storagePath || storagePath.includes("..") || storagePath.includes("\\")) {
    return false;
  }
  if (!SAFE_STORAGE_PATH_REGEX.test(storagePath)) {
    return false;
  }
  if (purpose === "qris") {
    return storagePath.startsWith("qris/");
  }
  return storagePath.startsWith("proofs/");
}

function computeSignature(
  secret: string,
  purpose: MediaPurpose,
  storagePath: string,
  exp: number
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${purpose}:${storagePath}:${exp}`)
    .digest("base64url");
}

/**
 * Generates a short-lived HMAC-SHA256 signed URL served through /api/media/signed
 * for Private Vercel Blob objects.
 */
export function createSignedMediaPath(params: {
  storagePath: string;
  expiresInSeconds?: number;
  purpose?: MediaPurpose;
  nowSeconds?: number;
}): string {
  const purpose: MediaPurpose =
    params.purpose ?? (params.storagePath.startsWith("qris/") ? "qris" : "proof");

  if (!isValidStoragePathForPurpose(params.storagePath, purpose)) {
    throw new Error("Invalid storage path for signed media URL.");
  }

  const secret = getSigningSecret();
  const ttl = Math.min(Math.max(params.expiresInSeconds ?? 300, 30), 900);
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = nowSec + ttl;
  const sig = computeSignature(secret, purpose, params.storagePath, exp);

  const search = new URLSearchParams({
    path: params.storagePath,
    purpose,
    exp: String(exp),
    sig,
  });

  return `/api/media/signed?${search.toString()}`;
}

export function verifySignedMediaParams(params: {
  path: string | null;
  purpose: string | null;
  exp: string | null;
  sig: string | null;
  nowSeconds?: number;
}):
  | { ok: true; path: string; purpose: MediaPurpose }
  | { ok: false; reason: string } {
  const { path, purpose, exp, sig } = params;

  if (!path || !purpose || !exp || !sig) {
    return { ok: false, reason: "Missing signed URL parameters." };
  }

  if (purpose !== "proof" && purpose !== "qris") {
    return { ok: false, reason: "Invalid media purpose." };
  }

  if (!isValidStoragePathForPurpose(path, purpose)) {
    return { ok: false, reason: "Invalid or mismatched media path." };
  }

  const expNum = Number(exp);
  if (!Number.isInteger(expNum) || expNum <= 0) {
    return { ok: false, reason: "Invalid expiration timestamp." };
  }

  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (nowSec > expNum) {
    return { ok: false, reason: "Signed URL has expired." };
  }

  let secret: string;
  try {
    secret = getSigningSecret();
  } catch {
    return { ok: false, reason: "Signing secret not configured." };
  }

  const expectedSig = computeSignature(secret, purpose, path, expNum);
  const actualBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { ok: false, reason: "Invalid media signature." };
  }

  return { ok: true, path, purpose };
}
