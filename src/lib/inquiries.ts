import "server-only";
import { db } from "./db";
import type { Shop } from "./dishes";

export const INQUIRY_KINDS = ["quality", "mistake", "other"] as const;
export type InquiryKind = (typeof INQUIRY_KINDS)[number];
export type Inquiry = {
  id: string; kind: InquiryKind; orderNumber: string | null; body: string; reply: string | null; createdAt: Date; providerName: string;
};

/** Of one shop, or of all shops for the operator. Those without a reply come first */
export async function listInquiries(providerId: string | null): Promise<Inquiry[]> {
  return db()<Inquiry[]>`
    select i.id, i.kind, i.order_number, i.body, i.reply, i.created_at, p.name as provider_name
    from inquiries i join providers p on p.id = i.provider_id
    where ${providerId}::uuid is null or i.provider_id = ${providerId}
    order by i.reply is not null, i.created_at desc limit 100`;
}
export async function addInquiry(shop: Shop, inquiry: { kind: InquiryKind; orderNumber: string | null; body: string }): Promise<void> {
  await db()`insert into inquiries ${db()({ ...inquiry, providerId: shop.providerId, askedBy: shop.userId })}`;
}
export async function replyTo(operatorId: string, id: string, reply: string): Promise<void> {
  await db()`update inquiries set reply = ${reply}, replied_by = ${operatorId}, replied_at = now() where id = ${id} and reply is null`;
}
