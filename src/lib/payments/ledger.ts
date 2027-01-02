import "server-only";
import type { TransactionSql } from "postgres";

export type Line = {
  account: "service" | "shop" | "platform" | "credit"; amount: number;
  providerId?: string; userId?: string; orderId?: string; rightId?: string; note?: string;
};

/** Records one movement of money. The database refuses lines that do not add up to 0 */
export async function post(tx: TransactionSql, kind: "payment" | "refund" | "payout" | "resale" | "adjustment", lines: Line[]): Promise<void> {
  const entryId = crypto.randomUUID();
  const rows = lines.filter((line) => line.amount !== 0).map((line) => ({
    entryId, kind, account: line.account, amount: line.amount, providerId: line.providerId ?? null, userId: line.userId ?? null,
    orderId: line.orderId ?? null, rightId: line.rightId ?? null, note: line.note ?? null,
  }));
  if (rows.length > 0) await tx`insert into ledger ${tx(rows)}`;
}
