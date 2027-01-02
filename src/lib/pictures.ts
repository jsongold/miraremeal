import type { Cuisine, MealKind } from "./types";

/** A dish that stands for each kind of food */
export const FOOD_PICTURES: Record<MealKind | Cuisine, string> = {
  meat: "/meals/teriyaki.svg", fish: "/meals/misoni.svg", vegetable: "/meals/mame.svg", japanese: "/meals/saba.svg", western: "/meals/tomato.svg",
};
