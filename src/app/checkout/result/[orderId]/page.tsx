import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser, isDevLogin } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { gateway } from "@/lib/payments/gateway";
import { getOrder } from "@/lib/place-order";
import styles from "../../checkout.module.css";
import { receiveNotice } from "../../pay-actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).checkout.title };
}

/** What became of a payment */
export default async function ResultPage({ params }: PageProps<"/checkout/result/[orderId]">) {
  const [{ orderId }, user, messages] = await Promise.all([params, getUser(), getMessages()]);
  if (!user) redirect("/login");
  const order = isId(orderId) ? await getOrder(user.id, orderId) : null;
  if (!order) notFound();
  const m = messages.checkout;
  return (
    <>
      <main className={styles.page}>
        <h1>{m.result[order.status]}</h1>
        <p>{m.result[`${order.status}Note`]}</p>
        {order.status !== "failed" && (
          <dl className={styles.totals}>
            <div><dt>{messages.orders.number("")}</dt><dd>{order.number}</dd></div>
            <div><dt>{m.total}</dt><dd>{messages.yen(order.total)}</dd></div>
          </dl>
        )}
        {gateway().isMock && <p className="muted">{m.mock}{!isDevLogin() && order.status !== "failed" && ` ${m.outside}`}</p>}
      </main>
      <footer className={styles.footer}>
        {order.status === "pending" && isDevLogin() && (["success", "failure"] as const).map((outcome) => (
          <form key={outcome} action={receiveNotice.bind(null, order.id, outcome)}><button className="chip">{m.result.notice[outcome]}</button></form>
        ))}
        {order.status === "failed" && order.canRetry
          ? <Link className="button" href={`/checkout/${order.proposalId}`}>{m.result.retry}</Link>
          : <Link className="button" href={order.status === "failed" ? "/orders" : "/orders?view=ordered"}>{order.status === "failed" ? m.toOrders : m.result.toOrdered}</Link>}
      </footer>
    </>
  );
}
