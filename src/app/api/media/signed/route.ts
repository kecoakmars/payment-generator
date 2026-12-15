import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { verifySignedMediaParams } from "@/lib/signed-media";
import { readPrivateBlobStream } from "@/lib/storage";

const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/**
 * Security Invariant #3 & #5:
 * Streams Private Vercel Blob objects ONLY after verifying:
 * 1. Valid, unexpired HMAC-SHA256 signature & matching purpose/prefix.
 * 2. For `purpose=proof`, ALSO re-verifies active Admin HTTP-only session cookie
 *    (defense-in-depth so leaked proof URLs still cannot be opened by non-admins).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const verified = verifySignedMediaParams({
    path: searchParams.get("path"),
    purpose: searchParams.get("purpose"),
    exp: searchParams.get("exp"),
    sig: searchParams.get("sig"),
  });

  if (!verified.ok) {
    return NextResponse.json(
      { error: verified.reason },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (verified.purpose === "proof") {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Admin session required to view payment proofs." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  try {
    const blob = await readPrivateBlobStream(verified.path);
    if (!blob) {
      return NextResponse.json(
        { error: "Media not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const safeContentType = ALLOWED_IMAGE_CONTENT_TYPES.has(blob.contentType)
      ? blob.contentType
      : "application/octet-stream";

    return new NextResponse(blob.stream, {
      status: 200,
      headers: {
        "Content-Type": safeContentType,
        "Content-Length": String(blob.size),
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengambil media privat." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
