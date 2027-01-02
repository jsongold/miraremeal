import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PickupCard } from "@/components/pickup-card";
import { getShared } from "@/lib/handover";
import { getLocale, getMessages } from "@/lib/i18n/server";
import checkout from "../../checkout/checkout.module.css";

// The link is the key to the dish, so it must not be found by a search engine or passed on to other sites
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).orders.pickup.title, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** For someone who picks a dish up for the buyer. Works without logging in */
export default async function SharedPickupPage({ params }: PageProps<"/r/[token]">) {
  const [{ token }, locale, m] = await Promise.all([params, getLocale(), getMessages()]);
  const pickup = await getShared(token, locale);
  if (!pickup) notFound();
  return <main className={checkout.page}><h1>{m.orders.pickup.title}</h1><PickupCard pickup={pickup} m={m} locale={locale} /></main>;
}
