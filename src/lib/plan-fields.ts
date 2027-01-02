import type { Dish } from "./dish-fields";
import { STORAGES } from "./dish-fields";
import type { Method } from "./types";

// When and how a shop hands over dishes. Checked the same way in the form and on the server.

export type PlanFields = {
  name: string;
  method: Method;
  /** 0 is Monday */
  weekdays: number[];
  /** HH:MM */
  startTime: string;
  windowMinutes: number;
  cutoffDays: number;
  cutoffTime: string;
  place: string | null;
  temperature: (typeof STORAGES)[number] | null;
  menuIds: string[];
};
export type Plan = PlanFields & { id: string; status: "active" | "stopped" };

export type PlanProblem = { wrong: string[] } | { problem: "cutoffLate" } | { problem: "temperatureWrong" | "shortLived"; names: string[] };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** Checks a plan from outside against the dishes of the shop */
export function parsePlan(input: unknown, dishes: Dish[]): { plan: PlanFields } | PlanProblem {
  const p = (typeof input === "object" && input !== null ? input : {}) as Partial<Record<keyof PlanFields, unknown>>;
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const isDelivery = p.method === "delivery";
  const chosen = dishes.filter((d) => Array.isArray(p.menuIds) && p.menuIds.includes(d.id));
  const wrong = Object.entries({
    name: text(p.name) !== "" && text(p.name).length <= 40,
    method: isDelivery || p.method === "pickup",
    weekdays: Array.isArray(p.weekdays) && p.weekdays.length > 0 && p.weekdays.every((d) => whole(d, 0, 6)),
    startTime: TIME.test(text(p.startTime)),
    windowMinutes: whole(p.windowMinutes, 15, 720),
    cutoffDays: whole(p.cutoffDays, 0, 14),
    cutoffTime: TIME.test(text(p.cutoffTime)),
    place: text(p.place).length <= 200,
    temperature: !isDelivery || STORAGES.includes(p.temperature as never),
    menuIds: chosen.length > 0 && Array.isArray(p.menuIds) && new Set(p.menuIds).size === chosen.length,
  }).filter(([, ok]) => !ok).map(([field]) => field);
  if (wrong.length > 0) return { wrong };
  const plan: PlanFields = {
    name: text(p.name), method: p.method as Method, weekdays: [...new Set(p.weekdays as number[])].sort(), startTime: text(p.startTime),
    windowMinutes: p.windowMinutes as number, cutoffDays: p.cutoffDays as number, cutoffTime: text(p.cutoffTime),
    place: isDelivery ? null : text(p.place) || null, temperature: isDelivery ? p.temperature as PlanFields["temperature"] : null,
    menuIds: chosen.map((d) => d.id),
  };
  if (plan.cutoffDays === 0 && plan.cutoffTime >= plan.startTime) return { problem: "cutoffLate" };
  const names = (list: Dish[]) => list.map((d) => d.name);
  const warm = chosen.filter((d) => isDelivery && d.storageId !== plan.temperature);
  if (warm.length > 0) return { problem: "temperatureWrong", names: names(warm) };
  const short = chosen.filter((d) => d.consumeHours !== null && d.consumeHours * 60 < plan.windowMinutes);
  if (short.length > 0) return { problem: "shortLived", names: names(short) };
  return { plan };
}
