import { resetDatabase } from "./reset";

process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL が設定されていません");
await resetDatabase(url);
console.log("データベースを初期化しました");
