import type { DateString, MealTime, Weekday } from "./types";

export const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"] as const;
export const MEAL_TIME_NAMES: Record<MealTime, string> = { lunch: "昼", dinner: "夜" };

const DAY = 24 * 60 * 60 * 1000;
const JST_OFFSET = 9 * 60 * 60 * 1000;

const utc = (date: DateString) => new Date(`${date}T00:00:00Z`).getTime();

export function jstDate(at: Date): DateString {
  return new Date(at.getTime() + JST_OFFSET).toISOString().slice(0, 10);
}

export function jstTime(at: Date): string {
  return new Date(at.getTime() + JST_OFFSET).toISOString().slice(11, 16).replace(/^0/, "");
}

export function addDays(date: DateString, days: number): DateString {
  return new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
}

export function weekdayOf(date: DateString): Weekday {
  return ((new Date(utc(date)).getUTCDay() + 6) % 7) as Weekday;
}

/** その日を含む週の月曜 */
export function mondayOf(date: DateString): DateString {
  return addDays(date, -weekdayOf(date));
}

/** 1/4 */
export function shortDate(date: DateString): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

/** 1/4(月) */
export function dateWithDay(date: DateString): string {
  return `${shortDate(date)}(${WEEKDAYS[weekdayOf(date)]})`;
}

/** 1/4(月) 18:00 */
export function dateTime(at: Date): string {
  return `${dateWithDay(jstDate(at))} ${jstTime(at)}`;
}

/** [0,1,2,3,4] を「月〜金」、[0,2] を「月・水」にする */
export function weekdayRange(days: readonly Weekday[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined) return "";
  if (sorted.length > 2 && last - first === sorted.length - 1) {
    return `${WEEKDAYS[first]}〜${WEEKDAYS[last]}`;
  }
  return sorted.map((day) => WEEKDAYS[day]).join("・");
}
