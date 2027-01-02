import "server-only";
import { db } from "./db";
import type { Shop } from "./dishes";

const STARTS = { "image/jpeg": [0xff, 0xd8, 0xff], "image/png": [0x89, 0x50, 0x4e, 0x47], "image/webp": [0x52, 0x49, 0x46, 0x46] };
const MAX_BYTES = 1_000_000;

/** Stores a picture and returns its address, or null if it is not a picture or too big */
export async function savePhoto(shop: Shop, bytes: Buffer): Promise<string | null> {
  const type = Object.entries(STARTS).find(([, start]) => start.every((byte, i) => bytes[i] === byte))?.[0];
  if (!type || bytes.length > MAX_BYTES) return null;
  const [photo] = await db()<{ id: string }[]>`
    insert into photos (provider_id, type, bytes) values (${shop.providerId}, ${type}, ${bytes}) returning id`;
  return `/photos/${photo!.id}`;
}
