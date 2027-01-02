import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { matchCode, newSecret } from "./totp";

// The second login step of people who run a shop (SE-02).

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

function key(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHash("sha256").update(`second-factor:${secret}`).digest();
}

function encrypt(plain: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

function decrypt(text: string): Buffer {
  const all = Buffer.from(text, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), all.subarray(0, 12));
  decipher.setAuthTag(all.subarray(12, 28));
  return Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]);
}

/** The secret to register in an authenticator app, or null once one is registered. It stays the same until then */
export async function getSetupSecret(userId: string): Promise<Buffer | null> {
  const [row] = await db()<{ secret: string; confirmedAt: Date | null }[]>`
    insert into second_factors (user_id, secret) values (${userId}, ${encrypt(newSecret())})
    on conflict (user_id) do update set user_id = excluded.user_id returning secret, confirmed_at`;
  return row!.confirmedAt ? null : decrypt(row!.secret);
}

/** The secret, to show the code in local development only */
export async function getSecret(userId: string): Promise<Buffer | null> {
  const [row] = await db()<{ secret: string }[]>`select secret from second_factors where user_id = ${userId}`;
  return row ? decrypt(row.secret) : null;
}

/** Checks a code. A right one also registers the app. After 5 wrong ones in a row, nothing is accepted for 15 minutes */
export async function checkCode(userId: string, code: string, now = new Date()): Promise<"ok" | "wrong" | "locked"> {
  return db().begin(async (tx) => {
    const [row] = await tx<{ secret: string; lastStep: string; failures: number; lockedUntil: Date | null }[]>`
      select secret, last_step, failures, locked_until from second_factors where user_id = ${userId} for update`;
    if (!row) return "wrong";
    if (row.lockedUntil && row.lockedUntil > now) return "locked";
    const step = matchCode(decrypt(row.secret), code, now, Number(row.lastStep));
    if (step !== null) {
      await tx`update second_factors set last_step = ${step}, failures = 0, locked_until = null,
        confirmed_at = coalesce(confirmed_at, ${now}) where user_id = ${userId}`;
      return "ok";
    }
    const failures = row.failures + 1;
    const locked = failures >= MAX_FAILURES;
    await tx`update second_factors set failures = ${locked ? 0 : failures},
      locked_until = ${locked ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null} where user_id = ${userId}`;
    return locked ? "locked" : "wrong";
  });
}
