import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import {
  getGeneratorDefaults,
  getStoreSettings,
} from "@/lib/store-settings";
import { getDatabaseUrl } from "@/lib/env";
import { getDb } from "@/db";
import { paymentMethods } from "@/db/schema";
import { createSignedObjectUrl } from "@/lib/storage";
import { AdminWorkspace } from "@/components/admin/admin-workspace";
import type { AdminPaymentMethodDTO } from "@/components/admin/types";

export const metadata: Metadata = {
  title: "Admin Workspace",
};

export const dynamic = "force-dynamic";

async function loadInitialMethods(): Promise<AdminPaymentMethodDTO[]> {
  if (!getDatabaseUrl()) {
    return [];
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(paymentMethods)
      .orderBy(desc(paymentMethods.createdAt));

    return Promise.all(
      rows.map(async (row) => {
        let qrisPreviewUrl: string | null = null;
        if (row.category === "QRIS" && row.qrisImageUrl) {
          try {
            qrisPreviewUrl = await createSignedObjectUrl(row.qrisImageUrl, 300);
          } catch {
            qrisPreviewUrl = null;
          }
        }
        return {
          id: row.id,
          category: row.category,
          providerName: row.providerName,
          accountNumber: row.accountNumber,
          accountName: row.accountName,
          qrisImageUrl: row.qrisImageUrl,
          qrisPreviewUrl,
          isMaintenance: row.isMaintenance,
          maintenanceNote: row.maintenanceNote,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        };
      })
    );
  } catch {
    return [];
  }
}

export default async function AdminPage() {
  const session = await requireAdmin({ redirectOnFail: true });
  const [settings, methods, generatorDefaults] = await Promise.all([
    getStoreSettings(),
    loadInitialMethods(),
    getGeneratorDefaults(),
  ]);

  return (
    <AdminWorkspace
      adminUsername={session.sub}
      initialSettings={settings}
      initialMethods={methods}
      initialGeneratorDefaults={generatorDefaults}
    />
  );
}
