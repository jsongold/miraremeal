import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { getMessages } from "@/lib/i18n/server";
import styles from "../../checkout.module.css";
import { NoticeButtons } from "./notice-buttons";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).checkout.title };
}

/** What became of a payment */
export default async function ResultPage({ params }: PageProps<"/checkout/result/[orderId]">) {
  const [{ orderId }, messages] = await Promise.all([params, getMessages()]);
  const order = await read("GET /orders/:id", { params: { id: orderId } });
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
        {order.isMock && <p className="muted">{m.mock}{!order.canChoose && order.status !== "failed" && ` ${m.outside}`}</p>}
      </main>
      <footer className={styles.footer}>
        {order.status === "pending" && order.canChoose && <NoticeButtons orderId={order.id} />}
        {order.status === "failed" && order.canRetry
          ? <Link className="button" href={`/checkout/${order.planId}`}>{m.result.retry}</Link>
          : <Link className="button" href={order.status === "failed" ? "/orders" : "/orders?view=ordered"}>{order.status === "failed" ? m.toOrders : m.result.toOrdered}</Link>}
      </footer>
    </>
  );
}
