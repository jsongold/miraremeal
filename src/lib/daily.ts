import "server-only";
import { db } from "./db";
import { makeOffers } from "./plans";
import { closeListings } from "./resale";
import { changeRights } from "./rights";

/** What has to happen once a day: new offers, the end of resales, and dishes nobody came for. Safe to repeat */
export async function runDaily(now = new Date()): Promise<void> {
  await makeOffers();
  await closeListings(now);
  await db().begin(async (tx) => {
    const old = await tx<{ id: string }[]>`
      select r.id from rights r join offers o on o.id = r.offer_id
      where r.status = 'valid' and o.method = 'pickup' and (r.item ->> 'consumeBy')::timestamptz <= ${now}`;
    await changeRights(tx, old.map((r) => r.id), ["valid"], "expired", "not picked up", null);
  });
}
