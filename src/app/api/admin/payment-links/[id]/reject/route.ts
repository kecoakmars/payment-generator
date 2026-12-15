import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentLinks, paymentProofs } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { computeExpiryFromNow } from "@/lib/format";
import { rejectDecisionSchema, uuidSchema } from "@/lib/validators";
import { canRejectFromStatus } from "@/lib/state-machine";

/**
 * Module 4: REJECT decision mutation.
 * Requires non-empty adminNote, transitions VERIFYING -> REJECTED, persists
 * admin_note & reviewed_at, and if allowReupload === true grants a fresh +15m
 * server-side window so the customer can re-upload without hitting stale expiry.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID tautan tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = rejectDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Catatan penolakan wajib diisi.",
      },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    const serverNow = new Date();
    const allowReupload = parsed.data.allowReupload;
    const reuploadExpiry = computeExpiryFromNow(serverNow);

    const result = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select({
          id: paymentLinks.id,
          status: paymentLinks.status,
          expiresAt: paymentLinks.expiresAt,
        })
        .from(paymentLinks)
        .where(eq(paymentLinks.id, id))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        return { kind: "not_found" as const };
      }

      if (!canRejectFromStatus(existing.status)) {
        return {
          kind: "invalid_state" as const,
          currentStatus: existing.status,
        };
      }

      const nextExpiresAt = allowReupload ? reuploadExpiry : existing.expiresAt;

      const [updatedLink] = await tx
        .update(paymentLinks)
        .set({
          status: "REJECTED",
          allowReupload,
          expiresAt: nextExpiresAt,
          updatedAt: serverNow,
        })
        .where(
          and(
            eq(paymentLinks.id, id),
            eq(paymentLinks.status, "VERIFYING")
          )
        )
        .returning({
          id: paymentLinks.id,
          status: paymentLinks.status,
          allowReupload: paymentLinks.allowReupload,
          expiresAt: paymentLinks.expiresAt,
        });

      if (!updatedLink) {
        return {
          kind: "invalid_state" as const,
          currentStatus: existing.status,
        };
      }

      const [latestProof] = await tx
        .select({ id: paymentProofs.id })
        .from(paymentProofs)
        .where(eq(paymentProofs.paymentLinkId, id))
        .orderBy(desc(paymentProofs.uploadedAt))
        .limit(1);

      if (latestProof) {
        await tx
          .update(paymentProofs)
          .set({
            adminNote: parsed.data.adminNote?.trim() || null,
            reviewedAt: serverNow,
          })
          .where(eq(paymentProofs.id, latestProof.id));
      }

      return { kind: "ok" as const, link: updatedLink };
    });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: "Tautan pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    if (result.kind === "invalid_state") {
      return NextResponse.json(
        {
          error: `Tidak dapat menolak tautan dengan status ${result.currentStatus}. Hanya tautan berstatus VERIFYING yang dapat ditolak.`,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      id: result.link.id,
      status: result.link.status,
      allowReupload: result.link.allowReupload,
      expiresAt: result.link.expiresAt.toISOString(),
      reviewedAt: serverNow.toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menolak pembayaran.",
      },
      { status: 500 }
    );
  }
}
