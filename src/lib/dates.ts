import type { DateString, Weekday } from "./types";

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

/** The Monday of the week that contains the date */
export function mondayOf(date: DateString): DateString {
  return addDays(date, -weekdayOf(date));
}

export function monthAndDay(date: DateString): [month: number, day: number] {
  return [Number(date.slice(5, 7)), Number(date.slice(8, 10))];
}

/** Joins 3 or more days in a row as a range (Mon-Fri), and lists the others (Mon, Wed) */
export function summarizeDays(
  days: readonly Weekday[],
  names: readonly string[],
  rangeMark: string,
  separator: string,
): string {
  const sorted = [...days].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined) return "";
  if (sorted.length > 2 && last - first === sorted.length - 1) {
    return `${names[first]}${rangeMark}${names[last]}`;
  }
  return sorted.map((day) => names[day]).join(separator);
}
