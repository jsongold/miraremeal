import { getMessages } from "@/lib/i18n/server";
import { OtherLogin } from "./other-login";

/** Shown at the address someone opened, when it is for shops or operators and they are neither */
export default async function Forbidden() {
  const m = (await getMessages()).app;
  return (
    <main className="notice">
      <h1>{m.forbidden}</h1>
      <p>{m.forbiddenLead}</p>
      <OtherLogin />
    </main>
  );
}
