import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentProofs } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { uuidSchema } from "@/lib/validators";
import { createSignedObjectUrl } from "@/lib/storage";

/**
 * Security Invariant #3 & #5:
 * Generates short-lived Signed URLs strictly on demand on the server ONLY after
 * re-verifying admin authentication via requireAdminApi().
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ proofId: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { proofId } = await context.params;
  if (!uuidSchema.safeParse(proofId).success) {
    return NextResponse.json(
      { error: "ID bukti pembayaran tidak valid." },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: paymentProofs.id,
        storagePath: paymentProofs.storagePath,
      })
      .from(paymentProofs)
      .where(eq(paymentProofs.id, proofId))
      .limit(1);

    const proof = rows[0];
    if (!proof) {
      return NextResponse.json(
        { error: "Bukti pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    const ttlSeconds = 180; // 3 minutes short-lived preview URL
    const signedUrl = await createSignedObjectUrl(proof.storagePath, ttlSeconds);

    if (!signedUrl) {
      return NextResponse.json(
        { error: "Gagal membuat Signed URL untuk bukti pembayaran." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        proofId: proof.id,
        signedUrl,
        expiresInSeconds: ttlSeconds,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal membuat Signed URL bukti pembayaran.",
      },
      { status: 500 }
    );
  }
}
