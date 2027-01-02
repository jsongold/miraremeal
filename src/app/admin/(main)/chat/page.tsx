import type { Metadata } from "next";
import { shopText } from "@/lib/i18n/shop-ja";
import { Chat } from "../chat";

export const metadata: Metadata = { title: shopText.chat.title };

export default function ChatPage() {
  return <Chat />;
}
