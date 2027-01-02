import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Codes of an authenticator app (RFC 6238: SHA-1, 30 seconds, 6 digits).

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

export const newSecret = (): Buffer => randomBytes(20);

/** The form that authenticator apps read */
export function base32(bytes: Uint8Array): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? []).map((part) => ALPHABET[parseInt(part.padEnd(5, "0"), 2)]).join("");
}

export function codeAt(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const number = digest.readUInt32BE(digest.at(-1)! & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, "0");
}

export const stepOf = (now: Date) => Math.floor(now.getTime() / STEP_MS);

/** Returns the step the code belongs to, or null. Allows a clock that is 30 seconds off, and no step up to lastStep */
export function matchCode(secret: Uint8Array, code: string, now: Date, lastStep: number): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const step = stepOf(now);
  return [step, step - 1, step + 1].find((s) => s > lastStep
    && timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(code))) ?? null;
}
