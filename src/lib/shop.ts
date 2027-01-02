import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getUser, passedSecondStep } from "./auth";
import { db } from "./db";
import type { Shop } from "./dishes";

/** The shop that a member runs, or null */
export async function getShopOf(userId: string): Promise<string | null> {
  const [row] = await db()<{ providerId: string }[]>`select provider_id from provider_members where user_id = ${userId}`;
  return row?.providerId ?? null;
}

/** Every screen and action of a shop starts here. Sends everyone else away */
export const requireShop = cache(async (): Promise<Shop> => {
  const user = await getUser();
  if (!user?.email) redirect("/login");
  const providerId = await getShopOf(user.id);
  if (!providerId) redirect("/me");
  if (!(await passedSecondStep(user.id))) redirect("/shop/verify");
  return { userId: user.id, providerId };
});

export type ShopDetails = {
  name: string; address: string; contact: string; invoiceNumber: string | null; latitude: number | null; longitude: number | null;
};
export async function getShopDetails(providerId: string): Promise<ShopDetails> {
  const [row] = await db()<ShopDetails[]>`
    select name, address, contact, invoice_number, latitude, longitude from providers where id = ${providerId}`;
  return row!;
}
export async function saveShopDetails(providerId: string, details: ShopDetails): Promise<void> {
  await db()`update providers set ${db()(details)} where id = ${providerId}`;
}

/** Checks the details form. Returns the fields that are wrong, or the values to store */
export function parseShopDetails(input: Record<keyof ShopDetails, string>): { details: ShopDetails } | { wrong: (keyof ShopDetails)[] } {
  const text = (field: keyof ShopDetails) => input[field].replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();
  const place = (field: "latitude" | "longitude") => (text(field) === "" ? null : Number(text(field).normalize("NFKC")));
  const details: ShopDetails = {
    name: text("name"), address: text("address"), contact: text("contact"),
    invoiceNumber: text("invoiceNumber").normalize("NFKC").toUpperCase() || null, latitude: place("latitude"), longitude: place("longitude"),
  };
  const { latitude, longitude } = details;
  const wrong: (keyof ShopDetails)[] = (["name", "address", "contact"] as const).filter((f) => details[f] === "" || details[f].length > 200);
  if (details.invoiceNumber && !/^T\d{13}$/.test(details.invoiceNumber)) wrong.push("invoiceNumber");
  if ((latitude === null) !== (longitude === null) || (latitude !== null && !(Math.abs(latitude) <= 90))) wrong.push("latitude");
  if (longitude !== null && !(Math.abs(longitude) <= 180)) wrong.push("longitude");
  return wrong.length > 0 ? { wrong } : { details };
}
