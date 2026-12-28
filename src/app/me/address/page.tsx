import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { BackButton } from "@/components/back-button";
import { getAddress } from "@/lib/addresses";
import { getUser } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import styles from "../me.module.css";
import { AddressForm } from "./address-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).address.title };
}

/** Adds or changes the delivery address. People who came from the order review return to it after saving */
export default async function AddressPage({ searchParams }: PageProps<"/me/address">) {
  const [user, m, params] = await Promise.all([getUser(), getMessages(), searchParams]);
  const plan = isId(params.plan) ? params.plan : null;
  if (!user?.email) redirect(plan ? `/login?plan=${plan}` : "/login");
  return (
    <main className={styles.page}>
      <BackButton fallback={plan ? `/checkout/${plan}` : "/me"} />
      <h1>{m.address.title}</h1>
      <AddressForm address={await getAddress(user.id)} plan={plan} />
    </main>
  );
}
