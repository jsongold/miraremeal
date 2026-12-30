import Link from "next/link";
import { getMessages } from "@/lib/i18n/server";
import { Icon } from "./icon";

/** Floats over the top screen, and leads everywhere: the account, search or chat, and the order */
export async function HomeBar({ inOrder }: { /** How many dishes are in Orders */ inOrder: number }) {
  const { nav, find, orders } = await getMessages();
  return (
    <nav className="home-bar" aria-label={nav.label}>
      <Link href="/me" aria-label={nav.me}><Icon name="person" size={24} /></Link>
      <Link href="/find"><Icon name="search" size={24} />{find.open}</Link>
      <Link href="/orders" aria-label={`${nav.orders} ${orders.placed(inOrder)}`}>
        <Icon name="bag" size={24} />{inOrder > 0 && <b>{inOrder}</b>}
      </Link>
    </nav>
  );
}
