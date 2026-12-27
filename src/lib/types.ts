// 画面、サービス、データベースの間で共有する型。

export type NutritionGoal = "balance" | "protein" | "salt" | "kcal";
export type MealKind = "meat" | "fish" | "vegetable";
export type MealTime = "lunch" | "dinner";

/** 曜日。0 が月曜、6 が日曜 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** 日本時間の日付。"2027-01-04" の形 */
export type DateString = string;

export type User = { id: string; email: string };

export type Preferences = {
  areaId: string;
  lunchDays: Weekday[];
  dinnerDays: Weekday[];
  weeklyBudget: number;
  excludedAllergens: string[];
  nutritionGoal: NutritionGoal;
  suggestionsEnabled: boolean;
};

export type Allergen = { id: string; name: string; required: boolean };
export type Area = { id: string; name: string };

/** 予約できる食事。商品、受取日時、期限をまとめたもの（offer_details の1行） */
export type Offer = {
  id: string;
  menuId: string;
  name: string;
  kind: MealKind;
  price: number;
  image: string | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  salt: number;
  allergens: string[];
  providerId: string;
  providerName: string;
  pickupDate: DateString;
  mealTime: MealTime;
  pickupStart: Date;
  pickupEnd: Date;
  consumeBy: Date;
  orderDeadline: Date;
};

/** 操作パネルで作る検索条件。受取方法は店舗受取だけなので、まだ持たない */
export type SearchConditions = {
  mode: "plan" | "items";
  lunchDays: Weekday[];
  dinnerDays: Weekday[];
  /** 献立なら1週間の合計、商品なら1食の上限（円） */
  budget: number;
  kind: MealKind | "any";
  goal: NutritionGoal;
};

export type PlanLine = { offer: Offer; price: number; score: number; reason: string | null };

export type PlanStatus = "proposed" | "superseded" | "dismissed";

/** 献立の提案。source が suggestion なら週1回のおすすめ、panel ならパネルで探した結果 */
export type Plan = {
  proposalId: string;
  source: "suggestion" | "panel";
  status: PlanStatus;
  weekStart: DateString;
  conditions: SearchConditions;
  lines: PlanLine[];
  total: number;
  /** 頼まれた食数のうち、条件に合う食事がなくて入らなかった数 */
  missing: number;
};

export type ItemResults = {
  conditions: SearchConditions;
  weekStart: DateString;
  offers: Offer[];
};

/** チャットの1件。文章とカードを時系列に並べる */
export type ChatEntry = { id: string; role: "user" | "system"; body: string; createdAt: Date } & (
  | { kind: "text" | "guide" }
  | { kind: "proposal"; plan: Plan }
  | { kind: "items"; results: ItemResults }
);
