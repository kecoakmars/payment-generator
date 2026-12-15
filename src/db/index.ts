import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { getDatabaseUrl } from "@/lib/env";

type DbInstance = PostgresJsDatabase<typeof schema>;

declare global {
  var __paymentGeneratorSql: ReturnType<typeof postgres> | undefined;
  var __paymentGeneratorDb: DbInstance | undefined;
}

export class DatabaseConfigurationError extends Error {
  constructor(message = "Database connection string is not configured.") {
    super(message);
    this.name = "DatabaseConfigurationError";
  }
}

export function getDb(): DbInstance {
  if (globalThis.__paymentGeneratorDb) {
    return globalThis.__paymentGeneratorDb;
  }

  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    throw new DatabaseConfigurationError(
      "Missing DATABASE_URL or POSTGRES_URL environment variable."
    );
  }

  const isLocalhost =
    databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");

  const sql =
    globalThis.__paymentGeneratorSql ??
    postgres(databaseUrl, {
      // Required for Supabase / PgBouncer transaction poolers on Vercel serverless
      prepare: false,
      max: process.env.NODE_ENV === "production" ? 5 : 10,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: isLocalhost ? false : "require",
    });

  const db = drizzle(sql, { schema });

  if (process.env.NODE_ENV !== "production") {
    globalThis.__paymentGeneratorSql = sql;
    globalThis.__paymentGeneratorDb = db;
  } else {
    globalThis.__paymentGeneratorSql = sql;
    globalThis.__paymentGeneratorDb = db;
  }

  return db;
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const url = getDatabaseUrl();
  if (!url) {
    return { ok: false, error: "Not configured" };
  }
  try {
    const db = getDb();
    await db.select().from(schema.storeSettings).limit(1);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Database unreachable",
    };
  }
}
