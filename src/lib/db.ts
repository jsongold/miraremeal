import "server-only";
import postgres from "postgres";

type Sql = ReturnType<typeof connect>;

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    // The Supabase connection pool (transaction mode) does not support prepared statements
    prepare: false,
    idle_timeout: 20,
    transform: postgres.camel,
  });
}

const store = globalThis as typeof globalThis & { __sql?: Sql };

/** One per process, so that reloads in development do not pile up connections */
export function db(): Sql {
  return (store.__sql ??= connect());
}
