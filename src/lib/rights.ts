import "server-only";
import type { TransactionSql } from "postgres";
import type { RightStatus } from "./order-views";

/** Changes the state of rights that are in one of the expected states, and records who did it and why. Returns the IDs that changed */
export async function changeRights(
  tx: TransactionSql, ids: string[], from: RightStatus[], to: RightStatus, reason: string, changedBy: string | null,
): Promise<string[]> {
  const rows = await tx<{ id: string; status: RightStatus }[]>`
    select id, status from rights where id = any(${ids}::uuid[]) and status = any(${from}::text[]) order by id for update`;
  if (rows.length === 0) return [];
  await tx`update rights set status = ${to} where id = any(${rows.map((r) => r.id)}::uuid[])`;
  await tx`insert into right_events ${tx(rows.map((r) => ({ rightId: r.id, fromStatus: r.status, toStatus: to, reason, changedBy })))}`;
  return rows.map((r) => r.id);
}
