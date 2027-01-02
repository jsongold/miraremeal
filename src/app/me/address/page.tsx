import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { read } from "@/api/page";
import { BackButton } from "@/components/back-button";
import { getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { loginPath } from "@/lib/next-path";
import styles from "../me.module.css";
import { AddressForm } from "./address-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).address.title };
}

/** Adds or changes the delivery address. People who came from the order review return to it after saving */
export default async function AddressPage({ searchParams }: PageProps<"/me/address">) {
  const [{ email }, m, params] = await Promise.all([read("GET /session"), getMessages(), searchParams]);
  const plan = isId(params.plan) ? params.plan : null;
  if (!email) redirect(plan ? `/login?plan=${plan}` : loginPath("/me/address"));
  return (
    <main className={styles.page}>
      <BackButton fallback={plan ? `/checkout/${plan}` : "/me"} />
      <h1>{m.address.title}</h1>
      <AddressForm address={await read("GET /address")} plan={plan} />
    </main>
  );
}
