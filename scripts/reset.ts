import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const root = new URL("..", import.meta.url);

/** Empties the database, then applies the migrations and loads the initial data and the samples. Only works on a local database */
export async function resetDatabase(url: string): Promise<void> {
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(hostname)) {
    throw new Error(`Only a local database can be reset: ${hostname}`);
  }
  const sql = postgres(url, { onnotice: () => {} });
  try {
    await sql.unsafe("drop schema public cascade; create schema public;");
    const migrations = new URL("supabase/migrations/", root);
    for (const file of (await readdir(migrations)).sort()) {
      await sql.unsafe(await readFile(new URL(file, migrations), "utf8"));
    }
    for (const file of ["supabase/data.sql", "scripts/seed.sql"]) {
      await sql.unsafe(await readFile(new URL(file, root), "utf8"));
    }
  } finally {
    await sql.end();
  }
}
