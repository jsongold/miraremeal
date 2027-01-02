"use server";

import { redirect } from "next/navigation";
import { signOut } from "@/lib/auth";

export async function logOut(): Promise<void> {
  await signOut();
  redirect("/login");
}
