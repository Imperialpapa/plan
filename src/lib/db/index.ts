import "server-only";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * With DATABASE_URL set, connects to that Postgres. Without it, runs an
 * embedded Postgres that stores its files in .data/, so the app works on a
 * fresh checkout with nothing to install.
 */
async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ drizzle }, { Pool }, { attachDatabasePool }] = await Promise.all([
      import("drizzle-orm/node-postgres"),
      import("pg"),
      import("@vercel/functions"),
    ]);
    // Hosted databases hand out sslmode=require. pg checks the certificate for that as well, but logs a
    // warning on every start that it will stop doing so. verify-full asks for the check by name.
    const connectionString = url.replace(/^(?!.*uselibpqcompat)(.*[?&]sslmode=)require\b/, "$1verify-full");
    const pool = new Pool({ connectionString });
    // The next query opens a new connection. Without a listener this error would end the process.
    pool.on("error", (error) => console.error("An idle database connection was lost:", error.message));
    // On Vercel, closes idle connections before the server is put to sleep.
    attachDatabasePool(pool);
    return drizzle({ client: pool, schema });
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. The embedded database only works on a machine with a disk.");
  }
  const [{ drizzle }, { migrate }, { PGlite }, { mkdir }] = await Promise.all([
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
    import("@electric-sql/pglite"),
    import("node:fs/promises"),
  ]);
  const dir = process.env.LOCAL_DATABASE_DIR ?? path.join(process.cwd(), ".data", "postgres");
  await mkdir(dir, { recursive: true });
  const db = drizzle({ client: new PGlite(dir), schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

// Kept on globalThis so hot reloading does not open the database twice.
const store = globalThis as { __db?: Promise<Db> };

export function getDb(): Promise<Db> {
  store.__db ??= connect().catch((error) => {
    store.__db = undefined;
    throw error;
  });
  return store.__db;
}
