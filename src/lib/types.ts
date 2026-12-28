// 画面、サービス、データベースの間で共有する型。

export type NutritionGoal = "balance" | "protein" | "salt" | "kcal";
export type MealKind = "meat" | "fish" | "vegetable";
export type Cuisine = "japanese" | "western";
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

/** 加工の段階。1 が下ごしらえ、4 ができたて。画面には番号を出さない */
export type Level = 1 | 2 | 3 | 4;
export type LevelOption = { id: Level; name: string; description: string };
/** 1食の中での役割。set は、それだけで1食になる品 */
export type DishRole = "main" | "side" | "staple" | "set";

/** 予約できる品。商品、受取日時、期限をまとめたもの（offer_details の1行） */
export type Offer = {
  id: string;
  menuId: string;
  level: Level;
  role: DishRole;
  method: Method;
  /** 家での作業時間（分） */
  homeMinutes: number;
  needsCooking: boolean;
  cookingSteps: string[];
  storageId: "ambient" | "chilled" | "frozen";
  remaining: number;
  /** 1回の配送ごとの送料。店舗受取なら 0 */
  shippingFee: number;
  name: string;
  kind: MealKind;
  cuisine: Cuisine | null;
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

/** 操作パネルで選ぶ検索条件 */
export type PanelConditions = {
  mode: "plan" | "items";
  lunchDays: Weekday[];
  dinnerDays: Weekday[];
  /** 献立なら1週間の合計（送料を含む）、商品なら1品の上限（円） */
  budget: number;
  kind: MealKind | Cuisine | "any";
  goal: NutritionGoal;
  maxEffort: Effort;
  priorities: Priority[];
  /** any なら、できたては登録した受け取り方を先に使う。registered は、登録した受け取り方だけ（おすすめ用） */
  method: Method | "any" | "registered";
};

/** ゆるめると増える条件と、増える数 */
export type Loosening =
  | { type: "effort"; effort: Effort; count: number }
  | { type: "method"; count: number };

/** 献立を組むときの条件。パネルにない分は、登録した好みから足す */
export type SearchConditions = PanelConditions & Pick<Preferences, "freshMethod">;

/** 献立の組み方の設定（settings の planning:<名前>） */
export type PlanningRules = {
  /** 1食100点の配点 */
  weights: { kind: number; nutrition: number; history: number; novelty: number; tradeoff: number };
  /** tradeoff を価格、品質、手間に分けるときの重み */
  normalWeight: number;
  priorityWeight: number;
  /** 主菜、副菜などの分類ごとに、組み合わせに使う品の数 */
  shortlist: number;
  /** 1食の目安（週の予算 ÷ 食数）の何倍まで候補にするか */
  maxPriceRatio: number;
  /** 1週間に使うお店の数の上限 */
  maxProviders: number;
  /** 冷凍の品を使う食事の、1週間の上限 */
  maxFrozen: number;
  /** 候補の平均をこの点数以上うわまわる項目だけを、選んだ理由として見せる */
  minReasonPoints: number;
};

/** いつの食事か */
export type MealSlot = { date: DateString; mealTime: MealTime };
/** 1食分。dishes の先頭は、主菜か、1食分の品 */
export type Meal = MealSlot & { dishes: Offer[] };

/** 選んだ理由 */
export type ReasonCode = "kind" | "nutrition" | Priority;

/** 提案の中の1食。price は提案したときの価格 */
export type PlanMeal = Meal & { price: number; score: number; reason: ReasonCode | null };

export type PlanStatus = "proposed" | "superseded" | "dismissed";

/** 利用者が提案を変えたこと。found が false なら、条件の中で変えられる食事がなかった */
export type PlanChange = MealSlot & { priceDiff: number; minutesDiff: number };
export type PlanNotice =
  | { action: Priority; found: false }
  | ({ action: Priority | "edit" | "remove"; found: true } & PlanChange)
  | { action: "save" | "unsave" };

/** 献立の提案。source が suggestion なら週1回のおすすめ、panel ならパネルで探した結果 */
export type Plan = {
  proposalId: string;
  /** 版が変わっても同じ、提案の番号 */
  groupId: string;
  source: "suggestion" | "panel";
  status: PlanStatus;
  weekStart: DateString;
  conditions: SearchConditions;
  meals: PlanMeal[];
  shipping: number;
  /** 送料を含む合計 */
  total: number;
  /** 頼まれた食数のうち、入っていない数 */
  missing: number;
  /** お店が提供をやめた品があり、見せられない食事の数 */
  gone: number;
  /** A dish now costs more or less than when it was proposed, even if the total is the same */
  repriced: boolean;
  saved: boolean;
  /** 最後にした操作の結果 */
  notice: PlanNotice | null;
};

export type ItemResults = {
  conditions: PanelConditions;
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
  /** 予算のほかに、ゆるめると食数が増える条件。おすすめでは伝えない */
  loosenings?: Loosening[];
  /** 1週間に使うお店の数の上限 */
  maxProviders: number;
};

/** 提案したときに選んだ食事。あとでお店が提供をやめても、文章は変えない */
export type Picked = { count: number; meals: MealTime[] };

/** 商品が見つからなかったとき、どうすれば見つかるか */
export type ItemsHint =
  | { type: "budget"; price: number }
  | { type: "kind"; count: number }
  | Loosening
  | { type: "none" };

/**
 * チャットの1件。文章とカードを時系列に並べる。
 * excluded は、選んだ言語でのアレルゲン名。
 * システムの文章は保存せず、中身だけを持つ。文章は表示のときに、選んだ言語で作る（entryText）。
 */
export type ChatEntry = { id: string; createdAt: Date } & (
  | { role: "user"; kind: "text"; body: string }
  | { role: "user"; kind: "request"; conditions: PanelConditions }
  | { role: "system"; kind: "guide" }
  | { role: "system"; kind: "proposal"; plan: Plan; picked: Picked; excluded: string[]; shortage: Shortage | null }
  | { role: "system"; kind: "items"; results: ItemResults; count: number; excluded: string[] }
  | { role: "system"; kind: "no-result"; hint: Shortage | ItemsHint; excluded: string[] }
);
