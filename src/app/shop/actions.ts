"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getUser, rememberSecondStep, signOut } from "@/lib/auth";
import { db } from "@/lib/db";
import { type ChatChange, readChat } from "@/lib/dish-chat";
import { parseDish } from "@/lib/dish-fields";
import { addDrafts, changeDishes, type Change, type Failure, listDishes, undoChanges } from "@/lib/dishes";
import { shopText as t } from "@/lib/i18n/shop-ja";
import { isId } from "@/lib/ids";
import { listAllergens } from "@/lib/preferences";
import { isOperator } from "@/lib/operator";
import { isAgentStopped } from "@/lib/settings";
import { checkCode } from "@/lib/second-factor";
import { getShopOf, parseShopDetails, requireShop, saveShopDetails, type ShopDetails } from "@/lib/shop";

// Every action checks the shop again, because it can be called without the screen.

export type Result = { ok: true; message?: string } | { ok: false; message: string };
const ok: Result = { ok: true };
const fail = (message: string): Result => ({ ok: false, message });
const names = (fields: readonly string[], labels: Record<string, string>) => fields.map((f) => labels[f] ?? f).join("、");

function failureText(failure: Failure): string {
  if (failure.error === "ordered") return t.form.orderedCount(failure.count);
  return failure.error === "incomplete" ? t.form.incomplete(names(failure.missing, t.fields)) : t.form[failure.error];
}

export async function verify(_last: Result, form: FormData): Promise<Result> {
  const user = await getUser();
  const runsShop = user?.email ? (await getShopOf(user.id)) !== null : false;
  if (!user?.email || !(runsShop || (await isOperator(user.id)))) redirect("/login");
  const result = await checkCode(user.id, String(form.get("code") ?? "").normalize("NFKC").replace(/\s/g, ""));
  if (result !== "ok") return fail(t.verify[result]);
  await rememberSecondStep(user.id);
  redirect(runsShop ? "/shop/dishes" : "/operator");
}

export async function logOut(): Promise<void> {
  await signOut();
  redirect("/login");
}

export async function addDish(): Promise<void> {
  const shop = await requireShop();
  const [id] = await addDrafts(shop, [{ name: t.dishes.untitled }]);
  redirect(`/shop/dishes/${id}`);
}

export async function saveDish(id: string, input: unknown): Promise<Result> {
  const shop = await requireShop();
  const parsed = parseDish(input, (await listAllergens("ja")).map((a) => a.id));
  if ("wrong" in parsed) return fail(t.form.wrong(names(parsed.wrong, { ...t.fields, ...t.form.nutrients, homeMinutes: t.form.homeMinutes, consumeHours: t.form.consumeHours })));
  if (!isId(id)) return fail(t.form.gone);
  const result = await changeDishes(shop, [{ id, set: parsed.dish }]);
  if ("error" in result) return fail(failureText(result));
  refresh();
  return { ok: true, message: t.saved };
}

export async function setDishStatus(id: string, sell: boolean): Promise<Result> {
  const shop = await requireShop();
  if (!isId(id)) return fail(t.form.gone);
  const result = await changeDishes(shop, [{ id, set: { status: sell ? "published" : "stopped" } }]);
  if ("error" in result) return fail(failureText(result));
  refresh();
  return ok;
}

const PHOTO_TYPES = { "image/jpeg": [0xff, 0xd8, 0xff], "image/png": [0x89, 0x50, 0x4e, 0x47], "image/webp": [0x52, 0x49, 0x46, 0x46] };
/** Stores a picture and returns its address */
export async function uploadPhoto(form: FormData): Promise<string | null> {
  const shop = await requireShop();
  const file = form.get("photo");
  if (!(file instanceof File) || file.size > 1_000_000) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = Object.entries(PHOTO_TYPES).find(([, start]) => start.every((byte, i) => bytes[i] === byte))?.[0];
  if (!type) return null;
  const [photo] = await db()<{ id: string }[]>`
    insert into photos (provider_id, type, bytes) values (${shop.providerId}, ${type}, ${bytes}) returning id`;
  return `/photos/${photo!.id}`;
}

export type ChatReply = { drafts: { id: string; name: string }[]; changes: ChatChange[]; notes: string[] };
/** Makes drafts right away, since nobody can buy them. Changes wait until the shop confirms them */
export async function sendChat(text: string): Promise<ChatReply> {
  const shop = await requireShop();
  if (await isAgentStopped()) return { drafts: [], changes: [], notes: [t.chat.stopped] };
  const read = readChat(String(text).slice(0, 2000), await listDishes(shop.providerId));
  const drafts = read.drafts.map((draft) => ({ ...draft, name: draft.name.slice(0, 40) }))
    .filter((draft) => "dish" in parseDish(draft, [])).slice(0, 20);
  const ids = drafts.length > 0 ? await addDrafts(shop, drafts) : [];
  if (ids.length > 0) refresh();
  const notes = [...read.unclear.map((u) => t.chat.unclear(u.names.join("、"))), ...read.unread.map(t.chat.unread)];
  return {
    drafts: ids.map((id, i) => ({ id, name: drafts[i]!.name })), changes: read.changes,
    notes: notes.length + ids.length + read.changes.length === 0 ? [t.chat.nothing] : notes,
  };
}

/** Applies what the shop confirmed. batchId undoes it */
export async function applyChat(changes: ChatChange[]): Promise<{ batchId: string } | { error: string }> {
  const shop = await requireShop();
  const list: Change[] = [];
  for (const { id, field, from, to } of Array.isArray(changes) ? changes.slice(0, 200) : []) {
    const valid = isId(id) && (field === "status" ? ["published", "stopped"].includes(to as string)
      : (field === "price" || field === "dailyCount") && to !== null && "dish" in parseDish({ [field]: to }, []));
    if (!valid) return { error: t.form.wrong(t.chat.fields[field] ?? "") };
    list.push({ id, set: { [field]: to }, seen: { [field]: from } });
  }
  const result = await changeDishes(shop, list, "chat");
  if ("error" in result) return { error: failureText(result) };
  refresh();
  return result;
}

export async function undoChat(batchId: string): Promise<Result> {
  const shop = await requireShop();
  if (!isId(batchId)) return fail(t.form.gone);
  const result = await undoChanges(shop, batchId);
  if ("error" in result) return fail(failureText(result));
  refresh();
  return ok;
}

export async function saveDetails(_last: Result, form: FormData): Promise<Result> {
  const shop = await requireShop();
  const fields = ["name", "address", "contact", "invoiceNumber", "latitude", "longitude"] as const;
  const parsed = parseShopDetails(Object.fromEntries(fields.map((f) => [f, String(form.get(f) ?? "")])) as Record<keyof ShopDetails, string>);
  if ("wrong" in parsed) return fail(t.settings.wrong(names(parsed.wrong, t.settings as never)));
  await saveShopDetails(shop.providerId, parsed.details);
  refresh();
  return { ok: true, message: t.saved };
}
