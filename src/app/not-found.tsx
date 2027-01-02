import Link from "next/link";
import { getMessages } from "@/lib/i18n/server";

export default async function NotFound() {
  const m = (await getMessages()).app;
  return (
    <main className="notice">
      <h1>{m.notFound}</h1>
      <p>{m.notFoundLead}</p>
      <Link className="button" href="/search">{m.toHome}</Link>
    </main>
  );
}
