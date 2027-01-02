import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { Icon } from "@/components/icon";
import { PickupCard } from "@/components/pickup-card";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getOrigin } from "@/lib/origin";
import checkout from "../../../checkout/checkout.module.css";
import { ShareButton } from "./share-button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).orders.pickup.title };
}

export default async function PickupPage({ params }: PageProps<"/orders/pickup/[rightId]">) {
  const [{ rightId }, locale, m] = await Promise.all([params, getLocale(), getMessages()]);
  const pickup = await read("GET /rights/:id/pickup", { params: { id: rightId }, query: { locale } });
  return (
    <>
      <header className={checkout.top}>
        <Link href="/orders?view=ordered" aria-label={m.checkout.back}><Icon name="back" /></Link><h1>{m.orders.pickup.title}</h1>
      </header>
      <main className={checkout.page}>
        <PickupCard pickup={pickup} m={m} locale={locale} />
        {pickup.status === "valid" && <ShareButton url={`${await getOrigin()}${pickup.sharePath}`} />}
      </main>
    </>
  );
}
