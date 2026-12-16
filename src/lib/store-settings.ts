import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { storeSettings, type GeneratorDefaults } from "@/db/schema";
import {
  DEFAULT_STORE_SETTINGS,
  isValidThemeId,
  isValidThemeMode,
  type PublicStoreSettings,
} from "@/config/themes";
import { getDatabaseUrl } from "@/lib/env";

const DEFAULT_ROW_ID = "default";

export async function getStoreSettings(): Promise<PublicStoreSettings> {
  if (!getDatabaseUrl()) {
    return DEFAULT_STORE_SETTINGS;
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.id, DEFAULT_ROW_ID))
      .limit(1);

    const row = rows[0];
    if (!row) {
      // Auto-seed default settings on first read
      try {
        await db
          .insert(storeSettings)
          .values({
            id: DEFAULT_ROW_ID,
            storeName: DEFAULT_STORE_SETTINGS.storeName,
            storeTagline: DEFAULT_STORE_SETTINGS.storeTagline,
            supportContact: DEFAULT_STORE_SETTINGS.supportContact,
            themeId: DEFAULT_STORE_SETTINGS.themeId,
            themeMode: DEFAULT_STORE_SETTINGS.themeMode,
          })
          .onConflictDoNothing();
      } catch {
        // Ignore race condition or missing table before bootstrap
      }
      return DEFAULT_STORE_SETTINGS;
    }

    return {
      storeName: row.storeName || DEFAULT_STORE_SETTINGS.storeName,
      storeTagline: row.storeTagline ?? null,
      supportContact: row.supportContact ?? null,
      themeId: isValidThemeId(row.themeId)
        ? row.themeId
        : DEFAULT_STORE_SETTINGS.themeId,
      themeMode: isValidThemeMode(row.themeMode)
        ? row.themeMode
        : DEFAULT_STORE_SETTINGS.themeMode,
    };
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

export async function updateStoreSettings(
  input: PublicStoreSettings
): Promise<PublicStoreSettings> {
  const db = getDb();
  const now = new Date();

  await db
    .insert(storeSettings)
    .values({
      id: DEFAULT_ROW_ID,
      storeName: input.storeName,
      storeTagline: input.storeTagline,
      supportContact: input.supportContact,
      themeId: input.themeId,
      themeMode: input.themeMode,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: storeSettings.id,
      set: {
        storeName: input.storeName,
        storeTagline: input.storeTagline,
        supportContact: input.supportContact,
        themeId: input.themeId,
        themeMode: input.themeMode,
        updatedAt: now,
      },
    });

  return input;
}

export async function getGeneratorDefaults(): Promise<GeneratorDefaults | null> {
  if (!getDatabaseUrl()) {
    return null;
  }

  try {
    const db = getDb();
    const rows = await db
      .select({ generatorDefaults: storeSettings.generatorDefaults })
      .from(storeSettings)
      .where(eq(storeSettings.id, DEFAULT_ROW_ID))
      .limit(1);

    return rows[0]?.generatorDefaults ?? null;
  } catch {
    return null;
  }
}

export async function saveGeneratorDefaults(
  defaults: GeneratorDefaults | null
): Promise<GeneratorDefaults | null> {
  const db = getDb();
  const now = new Date();

  await db
    .insert(storeSettings)
    .values({
      id: DEFAULT_ROW_ID,
      storeName: DEFAULT_STORE_SETTINGS.storeName,
      storeTagline: DEFAULT_STORE_SETTINGS.storeTagline,
      supportContact: DEFAULT_STORE_SETTINGS.supportContact,
      themeId: DEFAULT_STORE_SETTINGS.themeId,
      themeMode: DEFAULT_STORE_SETTINGS.themeMode,
      generatorDefaults: defaults,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: storeSettings.id,
      set: {
        generatorDefaults: defaults,
        updatedAt: now,
      },
    });

  return defaults;
}
