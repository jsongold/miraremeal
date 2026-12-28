import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { PreferenceName } from "@/app/chat/preference-form";
import type { Address, AddressField } from "../address-fields";
import type { DishProblem } from "../checkout";
import type { RightStatus } from "../order-views";
import type { ReviseFailure } from "../proposals";
import type { SearchQuery } from "../search";
import type {
  DateString, Effort, ItemsHint, Loosening, MealSlot, MealTime, Method, NutritionGoal, Offer, PanelConditions, PlanDiff, PlanNotice, Priority, QuickWeek,
  ReasonCode, Shortage, Weekday,
} from "../types";

// Japanese text for the UI. Other languages follow this shape (Messages).

const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];
const mealTimes: Record<MealTime, string> = { lunch: "昼", dinner: "夜" };
const kinds: Record<PanelConditions["kind"], string> = {
  any: "おまかせ", meat: "肉", fish: "魚", vegetable: "野菜", japanese: "和食", western: "洋食",
};
const priorityNames: Record<Priority, string> = { price: "価格", quality: "品質", ease: "手間" };
const storages: Record<Offer["storageId"], string> = { ambient: "常温", chilled: "冷蔵", frozen: "冷凍" };
type EffortNames = Record<Effort, string>;

/** Priorities, effort limit and receiving method. Leaves out what is not chosen */
const conditionDetails = ({ priorities, maxEffort, method }: PanelConditions, efforts: EffortNames) => [
  ...(priorities.length ? [`${priorities.map((p) => priorityNames[p]).join("と")}を重視`] : []),
  `手間は「${efforts[maxEffort]}」まで`,
  ...(method === "pickup" ? ["お店で受け取り"] : method === "delivery" ? ["配送で受け取り"] : []),
];
const goals: Record<NutritionGoal, string> = {
  balance: "バランス", protein: "たんぱく質", salt: "塩分", kcal: "カロリー",
};
const goalPhrases: Record<NutritionGoal, string> = {
  balance: "栄養バランス重視", protein: "たんぱく質多め", salt: "塩分少なめ", kcal: "カロリー控えめ",
};
const nutritionReasons: Record<NutritionGoal, string> = {
  balance: "栄養が目安に近い", protein: "たんぱく質が多め", salt: "塩分が少なめ", kcal: "カロリーが控えめ",
};

/** The change in price and work after an edit */
const difference = ({ priceDiff, minutesDiff }: { priceDiff: number; minutesDiff: number }) => {
  const price = priceDiff === 0 ? "値段は同じ" : `${yen(Math.abs(priceDiff))}${priceDiff < 0 ? "安く" : "高く"}なり`;
  const minutes =
    minutesDiff === 0 ? "手間は変わりません" : `手間は${Math.abs(minutesDiff)}分${minutesDiff < 0 ? "減ります" : "増えます"}`;
  return `${price}${priceDiff === 0 ? "で" : ""}、${minutes}。`;
};
const tunings: Record<Priority, string> = { price: "安く", quality: "質を上げる", ease: "手間を減らす" };

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;
/** Date with the weekday in parentheses */
const date = (day: DateString) => `${monthAndDay(day).join("/")}(${WEEKDAYS[weekdayOf(day)]})`;
const dateTime = (at: Date) => `${date(jstDate(at))} ${jstTime(at)}`;
const days = (list: Weekday[]) =>
  list.length === 7 ? "毎日" : summarizeDays(list, WEEKDAYS, "〜", "・");

const conditionDays = ({ lunchDays, dinnerDays }: Pick<PanelConditions, "lunchDays" | "dinnerDays">) =>
  [
    ...(lunchDays.length ? [`${days(lunchDays)}の昼`] : []),
    ...(dinnerDays.length ? [`${days(dinnerDays)}の夜`] : []),
  ].join("と");

export const ja = {
  /** What goes between sentences */
  sentenceGap: "",
  list: (items: string[]) => items.join("、"),
  yen,
  date,
  dateTime,
  dayAndMeal: (day: DateString, meal: MealTime) => `${monthAndDay(day).join("/")} ${mealTimes[meal]}`,
  /** Monday to Friday lunch, and so on */
  days: conditionDays,
  weekdays: WEEKDAYS,
  weekdayNames: WEEKDAYS.map((day) => `${day}曜`),
  /** Text for the small day buttons */
  weekdayButtons: WEEKDAYS,
  mealTimes,
  kinds,
  goals,

  app: {
    notFound: "ページが見つかりません",
    notFoundLead: "リンクが古いか、商品の提供が終わっています。",
    toChat: "Plan を開く",
    broken: "表示できませんでした",
    brokenLead: "少し待ってから、もう一度試してください。",
    retry: "もう一度試す",
    description: "近くのお店の食事を、1週間分まとめて予約できます。", language: "言語",
  },
  // The Japanese names of the menu tabs are not decided yet
  nav: { label: "メイン", chat: "Plan", search: "Search", orders: "Orders", me: "My page" },

  login: {
    pageTitle: "はじめる",
    headline: "近くのお店のごはんを、\n1週間分まとめて。",
    email: "メールアドレス",
    submit: "ログイン用リンクを送る",
    orderTitle: "会員登録",
    orderLead: "注文には登録が必要です。選んだ献立は、このまま残ります。",
    submitOrder: "登録して確認へ進む",
    returning: "登録済みの方も、同じボタンからログインできます。",
    devNote: "開発用の仮ログインです。メールは届きません。",
    sent: (email: string) =>
      `${email} にメールを送りました。このブラウザーで、メールのリンクを開くとログインできます。`,
    resend: "もう一度送る",
    linkInvalid: "リンクの期限が切れたか、別のブラウザーで開かれました。もう一度メールを送ってください。",
    rateLimited: "メールを続けて送れません。しばらくたってから、もう一度試してください。",
    notAllowed: "今は試験中のため、このメールアドレスには送れません。",
    sendFailed: "メールを送れませんでした。もう一度試してください。",
    emailMissing: "メールアドレスを入れてください。",
    emailInvalid: "メールアドレスを、name@example.com のような形で、半角で入れてください。",
  },

  preferences: {
    names: {
      allergens: "除くアレルゲン", days: "食べる日", budget: "1食の予算", effort: "手間の上限", priorities: "重視するもの",
      goal: "栄養の目標", freshMethod: "できたての受け取り", area: "受け取るエリア", weekly: "毎週のおすすめ",
    } as Record<PreferenceName, string>,
    priorityNames: { price: "価格", quality: "品質", ease: "手間の少なさ" } as Record<Priority, string>,
    methods: { pickup: "お店で受け取り", delivery: "配送" } as Record<Method, string>,
    moreAllergens: (count: number) => `ほかの${count}品目`,
    weeklyYes: "毎週受け取る",
    weeklyNo: "受け取らない",
    suggestionsNote: "好みに合わせて1週間分の食事を提案し、そのまま購入へ進める機能です。いつでも止められます。",
    title: "献立の好み",
    close: "好みを閉じる",
    /** Where the picker needs more than the name of the row */
    pickerTitles: { days: "毎週の食べる日" } as Partial<Record<PreferenceName, string>>,
    done: "完了",
    noAllergens: "除くものはない",
    noPriorities: "特にない",
    upTo: (amount: number) => `${yen(amount)}まで`,
    atMost: (meals: number, total: number) => `${meals}食で最大${yen(total)}。送料は別です。`,
    followNote: "変えると、今の献立も組み直します。保存した献立は変わりません。",
    followFailed: "保存しましたが、今の献立は組み直せませんでした。",
    noDays: "食べる日を、昼か夜から1日以上選んでください。",
    invalid: "保存できない項目がありました。ページを読み込み直して、もう一度選んでください。",
    failed: "保存できませんでした。もう一度試してください。",
  },

  me: {
    account: "アカウント",
    guest: "ログインすると、ほかの端末でも同じ好みと会話を使えます。登録も同じボタンからできます。",
    login: "ログイン・登録",
    logOut: "ログアウト",
    preferences: "献立の好み",
    weekly: "毎週のおすすめ",
    weeklyOn: "受け取る",
    weeklyOff: "受け取らない",
    change: "Plan で好みを変える",
    support: "問い合わせ",
  },

  chat: {
    title: "Plan",
    chooseConditions: "条件を選ぶ",
    log: "会話",
    you: "あなた",
    nothing: "今の条件で注文できる食事が見つかりません",
    fromDefaults: "標準の条件で組みました",
    fromPreferences: "今の好みで組みました",
    empty: "操作パネルで食べる日や予算を選ぶと、食事をさがせます。",
    openPanel: "操作パネルを開く",
    editConditions: "条件を直す",
    placeholder: "変えたいこと、食べたいもの",
    send: "送る",
    privacy: "氏名や住所は書かないでください。",
    searching: "さがしています…",
    sending: "送っています…",
    quick: "すぐ伝える",
    networkError: "通信できませんでした。もう一度試してください。",
    invalidConditions: "この条件ではさがせません。操作パネルで選び直してください。",
    searchFailed: "さがせませんでした。もう一度試してください。",
    textLength: (max: number) => `1〜${max}文字で書いてください。`,
    sendFailed: "送れませんでした。もう一度試してください。",
    cannotDismiss: "この提案は見送れません。",
    dismissFailed: "見送れませんでした。もう一度試してください。",
    tuning: "調整しています…",
    changeFailed: "変えられませんでした。もう一度試してください。",
  },

  panel: {
    title: "操作パネル",
    close: "操作パネルを閉じる",
    mode: "さがす",
    days: "食べる日",
    modes: { plan: "献立", items: "商品" } as Record<PanelConditions["mode"], string>,
    daysFor: (meal: MealTime) => `${mealTimes[meal]}に食べる日`,
    budgets: { plan: "1食の予算", items: "1品の予算" } as Record<PanelConditions["mode"], string>,
    priorities: "重視",
    priorityNames,
    effort: "手間の上限",
    kind: "料理",
    goal: "栄養",
    method: "受け取り",
    methods: { any: "どちらでも", pickup: "お店", delivery: "配送" },
    more: (names: string[]) => `${names.join("、")}も選ぶ`,
    less: (names: string[]) => `${names.join("、")}を閉じる`,
    excluded: (names: string[]) => `除くアレルゲン: ${names.join("、") || "なし"}`,
    changeExcluded: "（変える）",
    changePreferences: "好みを変える",
    reset: "条件を戻す",
    submit: "この条件でさがす",
  },

  cards: {
    nextWeek: "来週のおすすめ",
    editMeal: (day: DateString, meal: MealTime, name: string) => `${date(day)}の${mealTimes[meal]}、${name}を変える`,
    edit: "変える",
    editHint: "食事を押すと、詳しい内容を見られます。",
    moveHint: "写真をドラッグすると、食べる日を入れ替えられます。",
    moved: (to: { swapped?: boolean; priceDiff: number } & MealSlot, from: MealSlot) => {
      const name = (slot: MealSlot) => `${WEEKDAYS[weekdayOf(slot.date)]}曜の${mealTimes[slot.mealTime]}`;
      const price = to.priceDiff === 0 ? "" : `合計は${yen(Math.abs(to.priceDiff))}${to.priceDiff < 0 ? "安く" : "高く"}なります。`;
      return `${name(from)}${to.swapped ? `と${name(to)}を入れ替えました。` : `から${name(to)}へ動かしました。`}${price}`;
    },
    empty: "空いています",
    eatOn: "食べる日",
    /** dish is the one to swap with. null for the current day or an empty one */
    moveTo: (day: DateString, meal: MealTime, dish: string | null) =>
      `${date(day)}の${mealTimes[meal]}${dish ? `、${dish}と入れ替える` : ""}`,
    earlier: "前へ",
    later: "後へ",
    fresh: "できたて",
    /** Total work for one meal */
    work: (minutes: number, cooking: boolean) => (cooking ? `加熱が必要、${minutes}分` : `温める、${minutes}分`),
    noStaple: "主食は含まれません",
    cookingSteps: "加熱が必要な食事の調理方法",
    cookThrough: "主菜は中心まで火を通してください。",
    minutesTotal: "家での手間",
    minutesOfWeek: (minutes: number) => (minutes === 0 ? "なし" : `1週間で${minutes}分`),
    shipping: "送料",
    noShipping: "なし",
    deliveries: "受け取り",
    delivery: (at: string, provider: string, fee: number) => `${at}から配送、${provider}（送料${yen(fee)}）`,
    pickupOnDay: "できたては、食べる日にお店で受け取り",
    tune: "調整する",
    tunings,
    save: "保存する",
    saved: "保存中。押すと保存から外します",
    notice: (notice: PlanNotice, name: string) => {
      if (!("found" in notice)) return notice.action === "save" ? "保存しました。価格と在庫は確保されていません。" : "保存から外しました。";
      if (!notice.found) return "予算と手間の上限の中では、これ以上はありません。";
      const slot = `${WEEKDAYS[weekdayOf(notice.date)]}曜の${mealTimes[notice.mealTime]}`;
      return notice.action === "remove"
        ? `${slot}を外しました。${difference(notice)}`
        : `${slot}を${name}に変えました。${difference(notice)}`;
    },
    failures: {
      stale: "この提案は新しくなったか、見送り済みです。ページを読み込み直してください。",
      unavailable: "注文できなくなった食事か、今の好みに合わない食事があります。その食事を替えるか、外してください。",
      last: "最後の1食は外せません。",
      budget: "1食の予算を超えます。",
      providers: "1週間に使えるお店の数を超えます。",
      repeat: "同じ料理が、同じ週にもう入っています。",
      frozen: "冷凍の食事が、1週間の上限を超えます。",
      stock: "在庫が足りません。",
    } as Record<ReviseFailure, string>,
    suggestionFrom: (weekStart: DateString) => `${date(weekStart)}からのおすすめ`,
    newPlan: "新しい献立",
    items: "見つかった商品",
    itemCount: (count: number) => `${count}件`,
    planSummary: (count: number, total: number) => `${count}食 ${yen(total)}`,
    startsOn: (day: DateString) => `${date(day)}から`,
    average: (kcal: number, protein: number, salt: string) =>
      `1食の平均${kcal}kcal、たんぱく質${protein}g、食塩相当${salt}g`,
    orderUntil: (at: string) => `${at}まで予約できます。`,
    orderClosed: "予約の受付は終わりました。",
    confirm: "確認へ進む",
    itemsLater: "価格を押すと、今の献立に入れます。1品だけの注文は、まだできません。",
    toCart: (name: string, price: string) => `${name}（${price}）をカートに入れる`,
    pickupAt: (day: DateString, meal: MealTime) => `${date(day)}の${mealTimes[meal]}にお店で受け取り`,
    deliveredAt: (at: string) => `${at}から配送`,
    dismiss: "今週は見送る",
    dismissing: "見送っています…",
    dismissed: "見送りました",
    superseded: "新しい提案に変わりました",
    reason: (reason: ReasonCode, { kind, goal }: PanelConditions) =>
      reason === "kind" ? `${kinds[kind]}の希望に合う`
      : reason === "nutrition" ? nutritionReasons[goal]
      : { price: "価格が控えめ", quality: "受け取ってすぐ食べられる", ease: "手間が少ない" }[reason],
    conditions: (c: PanelConditions, efforts: EffortNames) =>
      [
        conditionDays(c),
        `${c.mode === "plan" ? "1食" : "1品"}${yen(c.budget)}まで`,
        ...conditionDetails(c, efforts),
        `料理は${kinds[c.kind]}`,
        `栄養は${goals[c.goal]}`,
      ].join("、"),
  },

  /** The screen for changing what is in a meal */
  meal: {
    title: (day: DateString, meal: MealTime) => `${WEEKDAYS[weekdayOf(day)]}曜の${mealTimes[meal]}`,
    level: "食事の種類",
    main: "主菜",
    complete: "食事",
    additions: "副菜と主食",
    optionWork: (minutes: number, cooking: boolean, storage: string) =>
      `${cooking ? "加熱" : "温める"}${minutes}分、${storage}`,
    storages,
    limited: "選べない種類は、手間の上限を超えるか、この日に受け取れる品がありません。",
    totals: { price: "価格", minutes: "手間", protein: "たんぱく質", salt: "食塩相当" },
    minutes: (n: number) => (n === 0 ? "なし" : `${n}分`),
    compare: (change: { priceDiff: number; minutesDiff: number }) => `今の献立と比べて、${difference(change)}`,
    same: "今の献立と同じ内容です。",
    noBetter: "予算と手間の上限の中では、これ以上はありません。",
    submit: "この食事にする",
    submitting: "変えています…",
    remove: "この日の食事を外す",
    failed: "変えられませんでした。もう一度試してください。",
  },

  search: {
    title: "Search",
    text: "料理名、お店",
    level: "加工の段階",
    allLevels: "全部",
    allNote: "食材から、できたての食事まで一緒に選べます。",
    date: "食べる日",
    anyDate: "いつでも",
    meal: "昼か夜",
    anyMeal: "昼と夜",
    more: (count: number) => (count ? `絞り込み（${count}）` : "絞り込み"),
    any: "指定しない",
    names: {
      effort: "手間", minutes: "作業時間", price: "価格", method: "受け取り", storage: "保存", kcal: "エネルギー",
      protein: "たんぱく質", salt: "食塩相当",
    },
    methods: { any: "どちらでも", pickup: "お店", delivery: "配送" } as Record<SearchQuery["method"], string>,
    upTo: (value: string) => `${value}まで`,
    atLeast: (value: string) => `${value}以上`,
    minutes: (n: number) => (n === 0 ? "0分" : `${n}分`),
    clear: "条件を消す",
    count: (n: number) => `${n}件`,
    sort: "並べ方",
    sorts: {
      ease: "手間が少ない順", price: "安い順", protein: "たんぱく質が多い順", kcal: "エネルギーが少ない順", salt: "食塩が少ない順",
    } as Record<SearchQuery["sort"], string>,
    excluded: (names: string[]) => `${names.join("、")}を含む商品は出していません。`,
    noneExcluded: "除くアレルゲンは選ばれていません。",
    changeExcluded: "Plan で変える",
    empty: "条件に合う商品がありません。条件を減らすと、見つかることがあります。",
    add: (name: string) => `${name}をカートに入れる`,
  },
  item: {
    back: "戻る",
    work: ({ level, homeMinutes, needsCooking, storageId }: Offer) =>
      level === 4 ? "できたて" : `${needsCooking ? "加熱" : "温める"}${homeMinutes}分、${storages[storageId]}`,
    receiving: ({ method, pickupDate, mealTime, pickupStart }: Offer) =>
      method === "pickup" ? `${date(pickupDate)}の${mealTimes[mealTime]}にお店で受け取り` : `${dateTime(pickupStart)}から配送`,
    summary: (level: string, provider: string) => `${level}、1人前。${provider}`,
    steps: "仕上げ方",
    needsCooking: "加熱が必要です。",
    cookThrough: "そのままでは食べられません。中心まで火を通してください。",
    together: "一緒に選べる副菜と主食",
    nutrition: "1人前の栄養",
    nutrients: { kcal: "エネルギー", protein: "たんぱく質", fat: "脂質", carbs: "炭水化物", salt: "食塩相当" },
    basis: { measured: "お店が登録した分析値です。", estimated: "お店が登録した推定値です。" },
    names: {
      allergens: "アレルゲン", ingredients: "原材料", effort: "家での手間", storage: "保存", deadline: "注文の締め切り",
      receive: "受け取り", shipping: "送料", seller: "販売者", place: "お店の場所",
    },
    noAllergens: "登録なし",
    effort: ({ level, homeMinutes, needsCooking }: Pick<Offer, "level" | "homeMinutes" | "needsCooking">) =>
      level === 4 ? "なし。そのまま食べられます" : needsCooking ? `加熱が必要、${homeMinutes}分` : `温める、${homeMinutes}分`,
    storages,
    dateTypes: { use_by: "消費期限", best_before: "賞味期限" },
    lasts: (days: number, until: string) => (days > 0 ? `到着から${days}日以上（${until}）` : until),
    until: (at: string) => `${at}まで`,
    pickupWindow: (from: string, to: string) => `${from}〜${to}、お店で`,
    deliveryWindow: (from: string, to: string) => `${from}〜${to}、配送`,
    fee: (yen: string) => `${yen}（1回の配送ごと）`,
    cancelTitle: "注文後のキャンセルと返金はできません",
    cancelNote: "注文する前に、内容と日時を確かめてください。",
    excluded: "あなたが除いているアレルゲンを含みます。献立には入れられません。",
    closed: "この商品の注文は締め切られました。",
    soldOut: "この商品は売り切れました。",
    add: "カートに入れる",
    close: "閉じる",
    chooseOwn: "入れる食事を自分で選ぶ",
    chooseMeal: "どの食事に入れますか？",
    chooseNote: "選ぶと、価格と手間の差を見てから決められます。",
    now: (names: string[]) => `今は、${names.join("、")}`,
    weekOf: (weekStart: DateString) => `${date(weekStart)}からの献立`,
    saved: "保存中",
    noPlan: "入れられる食事が、今の献立にありません。食べられる日、手間の上限、受け取り方が合わないか、主菜のない食事です。",
    noPreferences: "先に、Plan で1週間の献立を組んでください。",
    openChat: "Plan を開く",
  },

  orders: {
    title: "Orders",
    views: { ordered: "注文済み", saved: "保存中", calendar: "カレンダー" },
    view: "表示",
    byEating: "食べる日で見る",
    byReceiving: "受け取る日で見る",
    noOrders: "注文した食事はありません。",
    orderLater: "注文と支払いは、まだ使えません。",
    span: (from: DateString, to: DateString) => `${monthAndDay(from).join("/")}〜${monthAndDay(to).join("/")}`,
    window: (from: Date, to: Date) => `${dateTime(from)}〜${jstTime(to)}`,
    from: (provider: string, method: Method) => (method === "delivery" ? `${provider}から配送` : `${provider}で受け取り`),
    eatAt: (day: DateString, meal: MealTime) => `${date(day)}の${mealTimes[meal]}に食べる`,
    keep: { ambient: "常温で保存", chilled: "冷蔵庫へ", frozen: "冷凍庫へ" } as Record<Offer["storageId"], string>,
    consumeBy: (at: string) => `期限 ${at}`,
    cookingSteps: "加熱が必要です。仕上げ方を見る",
    dayTotal: (kcal: number, protein: number, salt: string) =>
      `この日の合計 ${kcal}kcal、たんぱく質${protein}g、食塩相当${salt}g`,
    weekTotal: (count: number, price: string, work: string) => `${count}食 ${price}、家での手間 ${work}`,
    work: (minutes: number) => (minutes === 0 ? "なし" : `${minutes}分`),
    status: {
      valid: "注文済み", shipped: "発送済み", on_sale: "リセール中", received: "受け取り済み", sold: "リセール済み",
      expired: "失効", refunded: "返金済み", saved: "保存中",
    } as Record<RightStatus | "saved", string>,
    /** Short enough for a calendar day */
    shortStatus: {
      valid: "注文済", shipped: "発送済", on_sale: "出品中", received: "済み", sold: "売れた", expired: "失効",
      refunded: "返金", saved: "保存中",
    } as Record<RightStatus | "saved", string>,
    savedNote: "まだ注文していないものです。価格と在庫は確保されていません。",
    plans: "献立",
    items: "商品",
    noPlans: "保存した献立はありません。Plan の献立から保存できます。",
    noItems: "保存した商品はありません。商品の詳細から保存できます。",
    planTitle: (from: DateString, to: DateString, count: number) =>
      from === to ? `${date(from)}、${count}食` : `${date(from)}〜${date(to)}、${count}食`,
    planNote: (work: string, until: string) => `家での手間 ${work}。${until}まで注文できます。`,
    closedMeals: (count: number) => `${count}食は、今は注文できません。食事を替えるか、外してください。`,
    closedPlan: "この献立は、今は注文できません。",
    closedItem: "今は注文できません。締め切り、売り切れ、除くアレルゲンのどれかに当たります。",
    remove: "外す",
    removeNamed: (name: string) => `${name}を保存から外す`,
    seePlan: "献立を見る",
    addToPlan: "献立へ",
    saveFailed: "保存を変えられませんでした。もう一度試してください。",
    month: (year: number, month: number) => `${year}年${month}月`,
    previous: "前の月",
    next: "次の月",
    nothing: "この日の予定はありません。",
    none: "予定なし",
    until: (at: string) => `まだ注文していません。${at}まで注文できます。`,
    closed: "まだ注文していません。注文は締め切られました。",
  },

  checkout: {
    title: "購入の確認",
    back: "献立に戻る",
    count: (count: number) => `${count}食`,
    seller: (name: string) => `販売者 ${name}`,
    receive: (method: Method, span: string) => (method === "delivery" ? `${span}に配送` : `${span}にお店で受け取り`),
    allergens: (names: string) => (names ? `アレルゲン ${names}` : "アレルゲンの登録なし"),
    problems: {
      excluded: "注文できません。除いているアレルゲンを含みます。",
      day: "注文できません。この日には食べられません。",
      closed: "注文できません。締め切りを過ぎました。",
      soldOut: "注文できません。在庫が足りません。",
      area: "注文できません。今の受取エリアでは受け取れません。",
    } as Record<DishProblem, string>,
    blocked: "注文できない品があります。その食事を替えるか、外してください。",
    /** Names the day the item is really for */
    wrongDay: (slot: MealSlot, dish: Offer) => {
      const at = ({ date: day, mealTime }: MealSlot) => `${date(day)}の${mealTimes[mealTime]}`;
      return dish.level === 4
        ? `注文できません。${at(slot)}の分がありません。この品は${at({ date: dish.pickupDate, mealTime: dish.mealTime })}の分です。`
        : `注文できません。${at(slot)}は、受け取る前か、期限を過ぎています。`;
    },
    replacements: "代わりの食事",
    noReplacement: "代わりに選べる食事がありません。",
    replace: "これにする",
    replaceWith: (name: string) => `代わりに${name}にする`,
    fix: "献立に戻って変える",
    gone: (count: number) => `お店が提供をやめたため、${count}食が献立から外れます。`,
    changed: (before: string, after: string) => `献立を組んだあとに、内容が変わりました。合計は${before}から${after}になります。`,
    reprice: "今の内容で確認し直す",
    duplicate: (day: DateString, meal: MealTime) => `${date(day)}の${mealTimes[meal]}には、もう注文した食事があります。`,
    subtotal: "商品の合計",
    total: "支払う額",
    orderBy: (at: string) => `${at}までに注文してください。価格と在庫は、まだ確保されていません。`,
    payWhen: "代金は、「同意して支払う」を押したときにカードで支払います。",
    noCancel: "支払ったあとのキャンセルと返金はできません。",
    resale: (days: number) =>
      `店で受け取る前か、発送の準備が始まる前なら、リセールに出せます。売れると、手数料を引いた額が${days}日使える残高になります。お店で受け取らなかった食事は、自動でリセールに出し、売れなければ失効します。`,
    pay: (total: string) => `同意して支払う ${total}`,
    payLater: "支払いは、まだ使えません。注文は確定していません。",
    stale: "この献立は、新しくなったか、見送り済みです。Plan で今の献立を確かめてください。",
    noPreferences: "除くアレルゲンを確かめるため、先に Plan で好みを選んでください。",
    failed: "確認し直せませんでした。もう一度試してください。",
  },
  address: {
    title: "届け先",
    enter: "届け先を入れる",
    change: "変える",
    missing: "配送の品があります。届け先を入れてください。",
    fields: {
      name: "名前", postalCode: "郵便番号", address: "都道府県、市区町村、番地", building: "建物名と部屋番号（なければ空欄）",
      phone: "電話番号",
    } as Record<AddressField, string>,
    errors: {
      name: "名前を50文字までで入れてください。",
      postalCode: "郵便番号を7桁の数字で入れてください。",
      address: "住所を200文字までで入れてください。",
      building: "建物名を100文字までで入れてください。",
      phone: "電話番号を、0から始まる10桁か11桁の数字で入れてください。",
    } as Record<AddressField, string>,
    use: "食事を届けるためだけに使います。",
    save: "保存する",
    saveAndReview: "保存して確認に戻る",
    failed: "保存できませんでした。もう一度試してください。",
    lines: ({ name, postalCode, address, building, phone }: Address) =>
      [name, `〒${postalCode.slice(0, 3)}-${postalCode.slice(3)} ${address}`, building, phone].filter(Boolean),
  },

  /** System text shown in the chat */
  talk: {
    request: (c: PanelConditions, efforts: EffortNames) =>
      [
        conditionDays(c),
        `${c.mode === "plan" ? "1食" : "1品"}${yen(c.budget)}まで`,
        ...conditionDetails(c, efforts),
        ...(c.kind === "any" ? [] : [kinds[c.kind]]),
        goalPhrases[c.goal],
      ].join("、") + `で${c.mode === "plan" ? "献立" : "商品"}をさがす`,
    plan: (weekStart: DateString, meals: MealTime[], count: number, budget: number) =>
      `${date(weekStart)}からの週の${meals.map((m) => `${mealTimes[m]}ごはん`).join("と")}を${count}食選びました。どれも1食${yen(budget)}以内です。`,
    /** One-tap kinds of week, also shown as what the user said */
    weeks: { busy: "忙しい週", save: "節約したい", light: "軽めに食べたい" } as Record<QuickWeek, string>,
    cart: (name: string) => `${name}をカートに入れる`,
    placed: (name: string, day: DateString, meal: MealTime) => `${name}を${date(day)}の${mealTimes[meal]}に入れました。`,
    updated: ({ count, ...change }: PlanDiff) =>
      count === 0 && change.priceDiff === 0 ? "提案の内容は変わりません。" : `提案を${count}食変えました。${difference(change)}`,
    leftOut: (names: string[]) => `カートに入れた${names.join("、")}は、条件に合わず外れました。`,
    notPlaced: (name: string) => `${name}は、今の提案に入れられませんでした。`,
    cartProblems: {
      excluded: "除いているアレルゲンを含みます。",
      unavailable: "締め切りを過ぎたか、売り切れています。",
      conditions: "手間の上限か、受け取り方の条件に合いません。",
      week: "提案の週の、選んだ日に食べられません。",
      main: "一緒に食べる主菜のある日がありません。",
      already: "もう提案に入っています。",
    },
    items: (weekStart: DateString, count: number) =>
      `${date(weekStart)}からの週に、条件に合う商品が${count}件ありました。`,
    noResult: "条件に合う食事が見つかりませんでした。",
    excluded: (names: string[]) => `${names.join("、")}を除いています。`,
    shortage: ({ missing, overBudget, raise, noOffer, noVariety, maxProviders }: Shortage) => [
      `${missing}食分が足りません。`,
      ...(overBudget === 0 ? []
        : raise ? [`1食の予算を${yen(raise.budget)}にすると、${raise.count}食増やせます。`]
        : [`${overBudget}食分は、1食の予算に収まる食事がありません。`]),
      ...(noOffer > 0 ? [`${noOffer}食分は、その日に食べられる食事がありません。`] : []),
      ...(noVariety > 0
        ? [`${noVariety}食分は、料理の種類が足りません（同じ料理は週1回、お店は週${maxProviders}つまでにしています）。`]
        : []),
    ],
    loosening: (hint: Loosening, efforts: EffortNames, unit: "meal" | "item") =>
      hint.type === "effort" ? `手間の上限を「${efforts[hint.effort]}」にすると、${hint.count}${unit === "meal" ? "食" : "件"}増やせます。`
      : `受け取りを「どちらでも」にすると、${hint.count}${unit === "meal" ? "食" : "件"}増やせます。`,
    itemsHint: (hint: Exclude<ItemsHint, Loosening>) =>
      hint.type === "budget" ? `1品の予算を${yen(hint.price)}にすると見つかります。`
      : hint.type === "kind" ? `料理を「${kinds.any}」にすると、${hint.count}件見つかります。`
      : "選んだ日に食べられて、条件に合う商品が出ていません。",
    guide: "文章での依頼は、まだ読み取れません。操作パネルで条件を選ぶと、献立や商品をさがせます。",
  },
};

export type Messages = typeof ja;
