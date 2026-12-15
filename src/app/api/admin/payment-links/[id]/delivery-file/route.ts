import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentLinks } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { uuidSchema } from "@/lib/validators";
import { readPrivateObjectStream } from "@/lib/storage";
import { sanitizeDeliveryFileName } from "@/lib/delivery-validation";

/**
 * Admin-only endpoint to verify/download a private delivery file attached to an order.
 */
export async function GET(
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
    const rows = await db
      .select({ deliveryFile: paymentLinks.deliveryFile })
      .from(paymentLinks)
      .where(eq(paymentLinks.id, id))
      .limit(1);

    const fileMeta = rows[0]?.deliveryFile;
    if (!fileMeta?.storagePath) {
      return NextResponse.json(
        { error: "File pengiriman tidak ditemukan." },
        { status: 404 }
      );
    }

    const blob = await readPrivateObjectStream(fileMeta.storagePath);
    if (!blob) {
      return NextResponse.json(
        { error: "File pengiriman tidak ditemukan di storage." },
        { status: 404 }
      );
    }

    const safeFileName = sanitizeDeliveryFileName(fileMeta.fileName);
    const encodedFileName = encodeURIComponent(safeFileName);

    return new NextResponse(blob.stream, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(blob.size),
        "Content-Disposition": `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodedFileName}`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengunduh file pengiriman." },
      { status: 500 }
    );
  }
}
