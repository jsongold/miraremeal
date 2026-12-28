import { randomUUID } from "node:crypto";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { Plan, Preferences, SearchConditions } from "@/lib/types";

/** The newest version of every plan with a message, oldest message first */
export async function storedPlans(userId: string, locale: "ja" | "en" = "ja"): Promise<Plan[]> {
  const [{ db }, { getPlans }] = await Promise.all([import("@/lib/db"), import("@/lib/proposals")]);
  const rows = await db()<{ groupId: string }[]>`
    select payload ->> 'groupId' as group_id from chat_messages
    where user_id = ${userId} and kind = 'proposal' group by 1 order by max(id)`;
  const plans = await getPlans(userId, rows.map((r) => r.groupId), locale);
  return rows.flatMap(({ groupId }) => plans.find((plan) => plan.groupId === groupId) ?? []);
}

/** Builds next week and stores it as a plan with a message, as suggestions were stored. Returns its ID */
export async function storePlan(
  userId: string, prefs: Preferences, conditions: SearchConditions, now: Date, source: Plan["source"] = "panel",
): Promise<string> {
  const [{ db }, { insertProposal }, { findWeekOffers }, { buildPlan }, { getPlanningRules }] = await Promise.all([
    import("@/lib/db"), import("@/lib/proposals"), import("@/lib/offers"), import("@/lib/planner"), import("@/lib/settings"),
  ]);
  const weekStart = addDays(mondayOf(jstDate(now)), 7);
  const offers = await findWeekOffers(prefs, conditions, weekStart, now, "ja");
  const { meals, shipping } = buildPlan(conditions, offers, weekStart, await getPlanningRules());
  const groupId = randomUUID();
  return db().begin(async (tx) => {
    const id = await insertProposal(tx, userId, now, { groupId, version: 1, source, weekStart, conditions, meals, shipping, savedAt: null });
    await tx`insert into chat_messages (user_id, kind, payload, created_at) values (${userId}, 'proposal', ${tx.json({ groupId })}, ${now})`;
    return id!;
  });
}
