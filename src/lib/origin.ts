import "server-only";
import { headers } from "next/headers";

/** The address the person opened the app at, for links that leave the app */
export async function getOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  return `${h.get("x-forwarded-proto") ?? (/^(localhost|127\.|192\.168\.)/.test(host) ? "http" : "https")}://${host}`;
}
