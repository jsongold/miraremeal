import Link from "next/link";
import { getMessages } from "@/lib/i18n/server";
import { Icon } from "./icon";

export async function BackToMe() {
  return <Link className="back" href="/me"><Icon name="back" />{(await getMessages()).nav.me}</Link>;
}
