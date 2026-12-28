import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const root = new URL("..", import.meta.url);

/** データベースを空にして、マイグレーションと見本のデータを入れ直す。手元のデータベースでだけ動く */
export async function resetDatabase(url: string): Promise<void> {
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(hostname)) {
    throw new Error(`手元のデータベースだけを初期化できます: ${hostname}`);
  }
  const sql = postgres(url, { onnotice: () => {} });
  try {
    await sql.unsafe("drop schema public cascade; create schema public;");
    const migrations = new URL("supabase/migrations/", root);
    for (const file of (await readdir(migrations)).sort()) {
      await sql.unsafe(await readFile(new URL(file, migrations), "utf8"));
    }
    await sql.unsafe(await readFile(new URL("scripts/seed.sql", root), "utf8"));
  } finally {
    await sql.end();
  }
}
