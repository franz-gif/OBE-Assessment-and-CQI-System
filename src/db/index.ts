import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdirSync } from "node:fs";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

const g = globalThis as unknown as { __obeDb?: DB };

/** Postgres (Neon) when DATABASE_URL is set, otherwise an embedded PGlite database in .data/ for local use. */
export function getDb(): DB {
  if (!g.__obeDb) {
    const url = process.env.DATABASE_URL;
    if (url) g.__obeDb = drizzlePg(new Pool({ connectionString: url, max: 5 }), { schema });
    else {
      const dir = process.env.PGLITE_DIR || ".data/pglite";
      mkdirSync(dir, { recursive: true });
      g.__obeDb = drizzlePglite(new PGlite(dir), { schema }) as unknown as DB;
    }
  }
  return g.__obeDb;
}

export { schema };
