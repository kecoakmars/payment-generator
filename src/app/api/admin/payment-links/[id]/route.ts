import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentLinks, paymentProofs } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { uuidSchema } from "@/lib/validators";
import {
  canDeleteFromStatus,
  DELETABLE_HISTORY_STATUSES,
} from "@/lib/state-machine";
import { deletePrivateObject } from "@/lib/storage";

/**
 * Deletes a single completed or failed payment history entry
 * (APPROVED, REJECTED, or EXPIRED) along with its cascaded payment_proofs
 * and cleans up associated private storage objects (proof images + delivery file).
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "ID riwayat pembayaran tidak valid." },
      { status: 400 }
    );
  }

  try {
    const db = getDb();

    const rows = await db
      .select({
        id: paymentLinks.id,
        status: paymentLinks.status,
        deliveryFile: paymentLinks.deliveryFile,
      })
      .from(paymentLinks)
      .where(eq(paymentLinks.id, id))
      .limit(1);

    const existing = rows[0];
    if (!existing) {
      return NextResponse.json(
        { error: "Riwayat pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!canDeleteFromStatus(existing.status)) {
      return NextResponse.json(
        {
          error: `Pesanan berstatus ${existing.status} masih aktif dan tidak dapat dihapus. Hanya riwayat APPROVED, REJECTED, atau EXPIRED yang dapat dihapus.`,
        },
        { status: 409 }
      );
    }

    const proofRows = await db
      .select({ storagePath: paymentProofs.storagePath })
      .from(paymentProofs)
      .where(eq(paymentProofs.paymentLinkId, existing.id));

    const [deleted] = await db
      .delete(paymentLinks)
      .where(
        and(
          eq(paymentLinks.id, existing.id),
          inArray(paymentLinks.status, [...DELETABLE_HISTORY_STATUSES])
        )
      )
      .returning({ id: paymentLinks.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Status pesanan berubah saat menghapus riwayat." },
        { status: 409 }
      );
    }

    // Best-effort cleanup of private storage assets (proofs + optional delivery file)
    const pathsToDelete: string[] = proofRows.map((p) => p.storagePath);
    if (existing.deliveryFile?.storagePath) {
      pathsToDelete.push(existing.deliveryFile.storagePath);
    }

    await Promise.all(
      pathsToDelete.map((storagePath) => deletePrivateObject(storagePath))
    );

    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghapus riwayat pembayaran.",
      },
      { status: 500 }
    );
  }
}
