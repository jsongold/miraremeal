import { timingSafeEqual } from "node:crypto";
import { runDaily } from "@/lib/daily";

/** Called once a day by Vercel, which sends CRON_SECRET. Closed while the secret is not set */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const [given, wanted] = [Buffer.from(request.headers.get("authorization") ?? ""), Buffer.from(`Bearer ${secret}`)];
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response(null, { status: 401 });
  await runDaily();
  return new Response(null, { status: 204 });
}
