// 画面、サービス、データベースの間で共有する型。

export type NutritionGoal = "balance" | "protein" | "salt" | "kcal";
export type MealKind = "meat" | "fish" | "vegetable";
export type MealTime = "lunch" | "dinner";

/** 曜日。0 が月曜、6 が日曜 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** 日本時間の日付。"2027-01-04" の形 */
export type DateString = string;

/** email が null の間は、まだ会員登録していない人 */
export type User = { id: string; email: string | null };

/** 家でかける手間。efforts の表の id */
export type Effort = "none" | "heat" | "cook";
/** 重視するもの。ease は手間の少なさ */
export type Priority = "price" | "quality" | "ease";
export type Method = "pickup" | "delivery";

export type Preferences = {
  areaId: string;
  lunchDays: Weekday[];
  dinnerDays: Weekday[];
  weeklyBudget: number;
  /** 家でかける手間の上限 */
  maxEffort: Effort;
  /** 入っていないものは「ふつう」 */
  priorities: Priority[];
  excludedAllergens: string[];
  nutritionGoal: NutritionGoal;
  /** できたての食事の受け取り方 */
  freshMethod: Method;
  suggestionsEnabled: boolean;
};

export type Allergen = { id: string; name: string; required: boolean };
export type Area = { id: string; name: string };
export type EffortOption = { id: Effort; name: string };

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

/** 選んだ理由。食べたいものに合うか、栄養の目標に近いか */
export type ReasonCode = "kind" | "nutrition";

export type PlanLine = { offer: Offer; price: number; score: number; reason: ReasonCode | null };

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

/** 献立の食数が足りない理由。overBudget、noOffer、noVariety の合計が missing になる */
export type Shortage = {
  missing: number;
  budget: number;
  overBudget: number;
  /** この額だけ予算を増やすと overBudget の分が埋まる。おすすめでは増額をすすめないので null */
  extraBudget: number | null;
  noOffer: number;
  noVariety: number;
};

/** 提案したときに選んだ食事。あとでお店が提供をやめても、文章は変えない */
export type Picked = { count: number; meals: MealTime[] };

/** 商品が見つからなかったとき、どうすれば見つかるか */
export type ItemsHint =
  | { type: "budget"; price: number }
  | { type: "kind"; count: number }
  | { type: "none" };

/**
 * チャットの1件。文章とカードを時系列に並べる。
 * excluded は、選んだ言語でのアレルゲン名。
 * システムの文章は保存せず、中身だけを持つ。文章は表示のときに、選んだ言語で作る（entryText）。
 */
export type ChatEntry = { id: string; createdAt: Date } & (
  | { role: "user"; kind: "text"; body: string }
  | { role: "user"; kind: "request"; conditions: SearchConditions }
  | { role: "system"; kind: "guide" }
  | { role: "system"; kind: "proposal"; plan: Plan; picked: Picked; excluded: string[]; shortage: Shortage | null }
  | { role: "system"; kind: "items"; results: ItemResults; count: number; excluded: string[] }
  | { role: "system"; kind: "no-result"; hint: Shortage | ItemsHint; excluded: string[] }
);
