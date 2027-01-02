import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type * as Auth from "@/lib/auth";
import { setUp } from "./order-helpers";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));
vi.mock("@/lib/supabase-login", () => ({
  sendLink: async () => ({ verifier: "v" }),
  completeLink: async (code: string) => (code === "good" ? "link@example.com" : null),
}));

let t: Awaited<ReturnType<typeof setUp>>;
let auth: typeof Auth;
beforeAll(async () => {
  t = await setUp();
  process.env.AUTH_MODE = "";
  process.env.SITE_URL = "http://localhost";
  auth = await import("@/lib/auth");
});
afterAll(() => t.sql.end());

it("remembers the page someone wanted until the email link works", async () => {
  await auth.requestLogin("link@example.com", null, "/admin/orders");
  expect(await auth.finishLogin("old")).toEqual({ done: false, plan: null, next: "/admin/orders" });
  expect(await auth.getUser()).toBeNull();
  expect(await auth.finishLogin("good")).toEqual({ done: true, plan: null, next: "/admin/orders" });
  expect((await auth.getUser())?.email).toBe("link@example.com");
  // Nothing is left for the next login
  expect(await auth.finishLogin("good")).toEqual({ done: false, plan: null, next: null });
});
