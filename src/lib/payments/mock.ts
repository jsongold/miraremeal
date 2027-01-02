import type { PaymentGateway, PaymentStatus } from "./gateway";

const RESULT: Record<string, PaymentStatus> = { success: "succeeded", failure: "failed", pending: "pending" };

/** Moves no money. The ledger of the app records what would have moved */
export const mockGateway: PaymentGateway = {
  isMock: true,
  async pay({ reference, outcome = "success" }) {
    return { reference, status: RESULT[outcome] ?? "succeeded" };
  },
  readNotice(message) {
    const { reference, outcome } = (message ?? {}) as Record<string, unknown>;
    const status = RESULT[String(outcome)];
    return typeof reference === "string" && status ? { reference, status } : null;
  },
  async refund() {},
  async payOut() {},
};
