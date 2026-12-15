import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { getStoreSettings, updateStoreSettings } from "@/lib/store-settings";
import { updateStoreSettingsSchema } from "@/lib/validators";
import { checkDatabaseHealth } from "@/db";
import { checkStorageHealth } from "@/lib/storage";
import { getIntegrationConfigStatus } from "@/lib/env";
import type { ThemeId, ThemeMode } from "@/db/schema";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const [settings, dbHealth, storageHealth] = await Promise.all([
    getStoreSettings(),
    checkDatabaseHealth(),
    checkStorageHealth(),
  ]);

  const config = getIntegrationConfigStatus();

  return NextResponse.json({
    settings,
    health: {
      database: dbHealth,
      storage: storageHealth,
      redis: {
        ok: config.redisConfigured,
        mode: config.redisConfigured ? "upstash" : "memory-fallback",
      },
      auth: {
        ok: config.authConfigured,
      },
    },
  });
}

export async function PATCH(request: Request) {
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

  const parsed = updateStoreSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Input pengaturan toko tidak valid.",
      },
      { status: 400 }
    );
  }

  try {
    const saved = await updateStoreSettings({
      storeName: parsed.data.storeName.trim() || "PayLink Studio",
      storeTagline: parsed.data.storeTagline?.trim() || null,
      supportContact: parsed.data.supportContact?.trim() || null,
      themeId: parsed.data.themeId as ThemeId,
      themeMode: parsed.data.themeMode as ThemeMode,
    });

    return NextResponse.json({ settings: saved });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan pengaturan toko.",
      },
      { status: 500 }
    );
  }
}
