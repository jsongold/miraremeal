import postgres from "postgres";
import { resetDatabase } from "./reset";

process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

if (process.argv.includes("--if-empty") && (await hasTables(url))) {
  console.log("Database already has tables, so it was left as is");
} else {
  await resetDatabase(url, ["seed.sql", "test-products.sql"]);
  console.log("Database initialized");
}

async function hasTables(url: string): Promise<boolean> {
  const sql = postgres(url);
  try {
    return (await sql`select 1 from pg_tables where schemaname = 'public' limit 1`).length > 0;
  } finally {
    await sql.end();
  }
}
