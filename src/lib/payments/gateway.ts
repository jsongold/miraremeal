import "server-only";
import { mockGateway } from "./mock";

// The one place where the app meets a payment service. Connecting a real one means writing another PaymentGateway.

export type PaymentStatus = "succeeded" | "failed" | "pending";
/** What the service says about a payment. It can say the same thing twice */
export type PaymentNotice = { reference: string; status: PaymentStatus };
/** Chosen on the screen while the service is a mock */
export type Outcome = "success" | "failure" | "pending";

export interface PaymentGateway {
  /** No money moves, so the screens say so */
  readonly isMock: boolean;
  /** reference is ours and is the same when a call is repeated */
  pay(payment: { reference: string; amount: number; outcome?: Outcome }): Promise<PaymentNotice>;
  /** Reads a message of the service. null if it did not come from the service */
  readNotice(message: unknown): PaymentNotice | null;
  refund(refund: { key: string; reference: string; amount: number }): Promise<void>;
  /** Sends a shop what it earned */
  payOut(payout: { key: string; providerId: string; amount: number }): Promise<void>;
}

export const gateway = (): PaymentGateway => mockGateway;
