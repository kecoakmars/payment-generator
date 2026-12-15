import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentLinks, paymentProofs } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { uuidSchema } from "@/lib/validators";
import { canApproveFromStatus } from "@/lib/state-machine";

/**
 * Module 4: APPROVE decision mutation.
 * Verifies valid transition (VERIFYING -> APPROVED), sets reviewed_at = serverNow.
 * Exclusively unlocks server-side delivery_content for the customer on /pay/[token].
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID tautan tidak valid." }, { status: 400 });
  }

  try {
    const db = getDb();
    const serverNow = new Date();

    const result = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select({ id: paymentLinks.id, status: paymentLinks.status })
        .from(paymentLinks)
        .where(eq(paymentLinks.id, id))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        return { kind: "not_found" as const };
      }

      if (!canApproveFromStatus(existing.status)) {
        return {
          kind: "invalid_state" as const,
          currentStatus: existing.status,
        };
      }

      const [updatedLink] = await tx
        .update(paymentLinks)
        .set({
          status: "APPROVED",
          allowReupload: false,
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
          updatedAt: paymentLinks.updatedAt,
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
          .set({ reviewedAt: serverNow })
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
          error: `Tidak dapat menyetujui tautan dengan status ${result.currentStatus}. Hanya tautan berstatus VERIFYING yang dapat disetujui.`,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      id: result.link.id,
      status: result.link.status,
      reviewedAt: serverNow.toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyetujui pembayaran.",
      },
      { status: 500 }
    );
  }
}
