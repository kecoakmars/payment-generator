import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentMethods } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { toggleMaintenanceSchema, uuidSchema } from "@/lib/validators";

/**
 * Dedicated live maintenance toggle endpoint.
 * Directly updates payment_methods.is_maintenance & maintenance_note in DB
 * so active PENDING customer links immediately reflect locked/active state.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID metode tidak valid." }, { status: 400 });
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

  const parsed = toggleMaintenanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Payload maintenance tidak valid.",
      },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    const [updated] = await db
      .update(paymentMethods)
      .set({
        isMaintenance: parsed.data.isMaintenance,
        maintenanceNote: parsed.data.isMaintenance
          ? (parsed.data.maintenanceNote?.trim() ||
            "Metode pembayaran ini sedang dalam pemeliharaan sementara.")
          : (parsed.data.maintenanceNote?.trim() || null),
        updatedAt: new Date(),
      })
      .where(eq(paymentMethods.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Metode pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ method: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui status maintenance.",
      },
      { status: 500 }
    );
  }
}
