import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/icon";
import { PickupCard } from "@/components/pickup-card";
import { getUser } from "@/lib/auth";
import { getPickup, qrPath } from "@/lib/handover";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { closeListings } from "@/lib/resale";
import { getOrigin } from "@/lib/origin";
import checkout from "../../../checkout/checkout.module.css";
import { ShareButton } from "./share-button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).orders.pickup.title };
}

export default async function PickupPage({ params }: PageProps<"/orders/pickup/[rightId]">) {
  const [{ rightId }, user, locale, m] = await Promise.all([params, getUser(), getLocale(), getMessages()]);
  if (!user) redirect("/login");
  await closeListings();
  const pickup = isId(rightId) ? await getPickup(user.id, rightId, locale) : null;
  if (!pickup) notFound();
  return (
    <>
      <header className={checkout.top}>
        <Link href="/orders?view=ordered" aria-label={m.checkout.back}><Icon name="back" /></Link><h1>{m.orders.pickup.title}</h1>
      </header>
      <main className={checkout.page}>
        <PickupCard pickup={pickup} m={m} locale={locale} />
        {pickup.status === "valid" && <ShareButton url={`${await getOrigin()}${qrPath(pickup.token)}`} />}
      </main>
    </>
  );
}
