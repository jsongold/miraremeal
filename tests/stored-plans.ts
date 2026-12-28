import type { Plan } from "@/lib/types";

/** The newest version of every plan with a message, oldest message first */
export async function storedPlans(userId: string, locale: "ja" | "en" = "ja"): Promise<Plan[]> {
  const [{ db }, { getPlans }] = await Promise.all([import("@/lib/db"), import("@/lib/proposals")]);
  const rows = await db()<{ groupId: string }[]>`
    select payload ->> 'groupId' as group_id from chat_messages
    where user_id = ${userId} and kind = 'proposal' group by 1 order by max(id)`;
  const plans = await getPlans(userId, rows.map((r) => r.groupId), locale);
  return rows.flatMap(({ groupId }) => plans.find((plan) => plan.groupId === groupId) ?? []);
}
