import { redirect } from "next/navigation";

/** The search panel only opens over another screen (see @sheet). Its address opens it over Search, also after a reload */
export default async function FindPage({ searchParams }: PageProps<"/find">) {
  const to = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])));
  to.set("find", "");
  redirect(`/search?${to}`);
}
