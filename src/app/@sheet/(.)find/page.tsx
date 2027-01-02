import { Find } from "@/app/find/find";
import { Sheet } from "@/components/sheet";
import { getMessages } from "@/lib/i18n/server";

/** The search panel over the screen that opened it */
export default async function FindSheet({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, m] = await Promise.all([searchParams, getMessages()]);
  return <Sheet label={m.find.open}><Find params={params} /></Sheet>;
}
