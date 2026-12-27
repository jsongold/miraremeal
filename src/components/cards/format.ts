import { WEEKDAYS, weekdayRange } from "@/lib/dates";
import { GOAL_NAMES, KIND_NAMES, yen } from "@/lib/labels";
import type { SearchConditions, Weekday } from "@/lib/types";

function daysText(days: Weekday[], meal: string): string {
  return days.length === WEEKDAYS.length ? `毎日の${meal}` : `${weekdayRange(days)}の${meal}`;
}

/** 検索に使った条件を、カードに出す1行にする */
export function conditionsText(c: SearchConditions): string {
  return [
    c.lunchDays.length > 0 && daysText(c.lunchDays, "昼"),
    c.dinnerDays.length > 0 && daysText(c.dinnerDays, "夜"),
    c.mode === "plan" ? `合計${yen(c.budget)}まで` : `1食${yen(c.budget)}まで`,
    `料理は${KIND_NAMES[c.kind]}`,
    `栄養は${GOAL_NAMES[c.goal]}`,
  ].filter(Boolean).join("、");
}
