import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentLinks } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { computeExpiryFromNow } from "@/lib/format";
import { uuidSchema } from "@/lib/validators";
import { canExtendFromStatus } from "@/lib/state-machine";

/**
 * Module 4: EXTEND decision mutation.
 * For PENDING or EXPIRED links, resets status = 'PENDING' and sets
 * expires_at = serverNow + 15 minutes.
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
    const nextExpiresAt = computeExpiryFromNow(serverNow);

    const existingRows = await db
      .select({ id: paymentLinks.id, status: paymentLinks.status })
      .from(paymentLinks)
      .where(eq(paymentLinks.id, id))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return NextResponse.json(
        { error: "Tautan pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!canExtendFromStatus(existing.status)) {
      return NextResponse.json(
        {
          error: `Tautan berstatus ${existing.status} tidak dapat diperpanjang. Hanya PENDING atau EXPIRED yang dapat di-extend.`,
        },
        { status: 409 }
      );
    }

    const [updated] = await db
      .update(paymentLinks)
      .set({
        status: "PENDING",
        allowReupload: false,
        expiresAt: nextExpiresAt,
        updatedAt: serverNow,
      })
      .where(
        and(
          eq(paymentLinks.id, id),
          inArray(paymentLinks.status, ["PENDING", "EXPIRED"])
        )
      )
      .returning({
        id: paymentLinks.id,
        status: paymentLinks.status,
        expiresAt: paymentLinks.expiresAt,
      });

    if (!updated) {
      return NextResponse.json(
        { error: "Status tautan berubah saat memperpanjang waktu." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      id: updated.id,
      status: updated.status,
      expiresAt: updated.expiresAt.toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memperpanjang tautan pembayaran.",
      },
      { status: 500 }
    );
  }
}
