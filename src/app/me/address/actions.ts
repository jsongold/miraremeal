"use server";

import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { ADDRESS_FIELDS, type AddressField, parseAddress } from "@/lib/address-fields";
import { saveAddress } from "@/lib/addresses";
import { getUser } from "@/lib/auth";

export type AddressState = { values: Record<AddressField, string>; wrong: AddressField[]; failed: boolean };

export async function submitAddress(_: AddressState, form: FormData): Promise<AddressState> {
  const plan = form.get("plan");
  const user = await getUser();
  if (!user?.email) redirect(isId(plan) ? `/login?plan=${plan}` : "/login");
  const values = Object.fromEntries(ADDRESS_FIELDS.map((field) => {
    const value = form.get(field);
    return [field, typeof value === "string" ? value : ""];
  })) as Record<AddressField, string>;
  const parsed = parseAddress(values);
  if ("wrong" in parsed) return { values, wrong: parsed.wrong, failed: false };
  const saved = await saveAddress(user.id, parsed.address).catch((error: unknown) => {
    // Log only the kind of error, so that the address stays out of the logs
    console.error("Could not save the address", error instanceof Error ? error.name : "");
    return false;
  });
  if (!saved) return { values, wrong: [], failed: true };
  redirect(isId(plan) ? `/checkout/${plan}` : "/me");
}
