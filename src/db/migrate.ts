// Applies drizzle/*.sql to DATABASE_URL (Postgres/Neon) or to the local PGlite database.
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { getDb } from "./index";

export async function runMigrations() {
  const db = getDb();
  const cfg = { migrationsFolder: "drizzle" };
  if (process.env.DATABASE_URL) await migratePg(db, cfg);
  else await migratePglite(db as unknown as PgliteDatabase<Record<string, never>>, cfg);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("src/db/migrate.ts")) {
  runMigrations()
    .then(() => {
      console.log(`Migrations applied to ${process.env.DATABASE_URL ? "DATABASE_URL" : "local PGlite (.data/)"}.`);
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
