import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import {
  getGeneratorDefaults,
  saveGeneratorDefaults,
} from "@/lib/store-settings";
import { saveGeneratorDefaultsSchema } from "@/lib/validators";

/**
 * Admin-only persistence for saved Generator Link defaults so the operator
 * doesn't have to re-enter recurring fields (TnC, duration, payment methods,
 * delivery template, etc.) on every payment link.
 */
export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const defaults = await getGeneratorDefaults();
  return NextResponse.json(
    { defaults },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}

export async function PUT(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = saveGeneratorDefaultsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Pengaturan generator tidak valid.",
      },
      { status: 400 }
    );
  }

  try {
    const saved = await saveGeneratorDefaults(parsed.data);
    return NextResponse.json({ ok: true, defaults: saved });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan pengaturan default generator.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    await saveGeneratorDefaults(null);
    return NextResponse.json({ ok: true, defaults: null });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghapus pengaturan default generator.",
      },
      { status: 500 }
    );
  }
}
