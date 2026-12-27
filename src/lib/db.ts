import "server-only";
import postgres from "postgres";

type Sql = ReturnType<typeof connect>;

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL が設定されていません");
  return postgres(url, {
    // Supabase の接続プール（transaction モード）では、準備済みの文を使えない
    prepare: false,
    idle_timeout: 20,
    transform: postgres.camel,
  });
}

const store = globalThis as typeof globalThis & { __sql?: Sql };

/** 開発中の再読み込みで接続が増えないように、プロセスごとに1つだけ作る */
export function db(): Sql {
  return (store.__sql ??= connect());
}
