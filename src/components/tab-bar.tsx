import Link from "next/link";
import { Icon } from "./icon";

const TABS = [
  { id: "chat", label: "チャット", icon: "chat", href: "/chat" },
  { id: "search", label: "さがす", icon: "search", href: null },
  { id: "plan", label: "献立", icon: "calendar", href: null },
  { id: "me", label: "マイページ", icon: "person", href: null },
] as const;

/** 下のタブ。まだ作っていない画面は押せない */
export function TabBar({ current }: { current: (typeof TABS)[number]["id"] }) {
  return (
    <nav className="tab-bar" aria-label="メイン">
      {TABS.map(({ id, label, icon, href }) =>
        href ? (
          <Link key={id} href={href} aria-current={id === current ? "page" : undefined}>
            <Icon name={icon} />
            {label}
          </Link>
        ) : (
          <span key={id} aria-disabled="true">
            <Icon name={icon} />
            {label}
          </span>
        ),
      )}
    </nav>
  );
}
