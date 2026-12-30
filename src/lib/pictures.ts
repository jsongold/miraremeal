import type { Cuisine, Level, MealKind } from "./types";

/** A dish that stands for each kind of food, and for each level of readiness */
export const FOOD_PICTURES: Record<MealKind | Cuisine, string> = {
  meat: "/meals/teriyaki.svg", fish: "/meals/misoni.svg", vegetable: "/meals/mame.svg", japanese: "/meals/saba.svg", western: "/meals/tomato.svg",
};
export const LEVEL_PICTURES: Record<Level, string> = {
  1: "/meals/shiokoji.svg", 2: "/meals/hijiki.svg", 3: "/meals/tsukune.svg", 4: "/meals/soboro.svg",
};
