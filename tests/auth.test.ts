import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type * as Auth from "@/lib/auth";
import type { db as Db } from "@/lib/db";
import { needsRegistration } from "@/lib/registration";
import type * as Settings from "@/lib/settings";
import { resetDatabase } from "../scripts/reset";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

let auth: typeof Auth;
let settings: typeof Settings;
let db: typeof Db;

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  await resetDatabase(url);
  Object.assign(process.env, { DATABASE_URL: url, AUTH_SECRET: "test", AUTH_MODE: "dev" });
  delete process.env.VERCEL;
  auth = await import("@/lib/auth");
  settings = await import("@/lib/settings");
  ({ db } = await import("@/lib/db"));
});
beforeEach(() => jar.clear());
afterAll(async () => {
  await db?.().end();
});

const newEmail = () => `${crypto.randomUUID()}@example.com`;

it("turns a guest who signs up into a member with the same ID", async () => {
  const guest = await auth.startGuest();
  expect(await auth.getUser()).toEqual({ id: guest.id, email: null });
  const email = newEmail();
  await auth.requestLogin(email);
  expect(await auth.getUser()).toEqual({ id: guest.id, email });
});

it("does not accept a cookie from before signup as the member", async () => {
  await auth.startGuest();
  const before = jar.get("session")!;
  await auth.requestLogin(newEmail());
  jar.set("session", before);
  expect(await auth.getUser()).toBeNull();
});

it("switches to the member for a known address and keeps the member's preferences", async () => {
  const email = newEmail();
  await auth.requestLogin(email);
  const member = await auth.getUser();
  jar.clear();
  const guest = await auth.startGuest();
  await auth.requestLogin(email);
  expect(await auth.getUser()).toEqual(member);
  expect(member!.id).not.toBe(guest.id);
});

it("rejects an altered cookie", async () => {
  const guest = await auth.startGuest();
  const other = await auth.startGuest();
  jar.set("session", [guest.id, ...jar.get("session")!.split(".").slice(1)].join("."));
  expect(other.id).not.toBe(guest.id);
  expect(await auth.getUser()).toBeNull();
});

it("rejects an expired cookie and one with an altered expiry", async () => {
  const guest = await auth.startGuest();
  const [id, expires, signature] = jar.get("session")!.split(".");
  jar.set("session", [id, Number(expires) + 60, signature].join("."));
  expect(await auth.getUser()).toBeNull();
  jar.set("session", [id, expires, signature].join("."));
  expect((await auth.getUser())!.id).toBe(guest.id);
  vi.useFakeTimers({ now: Number(expires) * 1000, toFake: ["Date"] });
  try {
    expect(await auth.getUser()).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("switches when to ask for signup by the Mode setting, and always asks when ordering", async () => {
  const now = async () => (await settings.getStrategies()).registration;
  expect(await now()).toBe("first-order");
  expect(needsRegistration(await now(), "open")).toBe(false);
  expect(needsRegistration(await now(), "order")).toBe(true);

  await db()`insert into settings (key, value) values
    ('mode:strict', '{"registration": "on-open"}'), ('mode', '"strict"')`;
  expect(needsRegistration(await now(), "open")).toBe(true);
  expect(() => needsRegistration("unknown", "open")).toThrow();
  await expect(db()`update settings set value = '"x"'`).rejects.toThrow("append-only");
});

it("does not publish an item that needs cooking without cooking steps", async () => {
  await expect(db()`update menus set cooking_steps = '{}' where level = 1`).rejects.toThrow("menus_cooking_steps");
});
