import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getPreferences } from "@/lib/preferences";

export default async function Home() {
  const user = await getUser();
  if (!user) redirect("/login");
  redirect((await getPreferences(user.id)) ? "/chat" : "/preferences");
}
