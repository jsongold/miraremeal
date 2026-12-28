import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { ReviseFailure } from "../proposals";
import type {
  DateString, Effort, ItemsHint, Loosening, MealTime, Method, NutritionGoal, PanelConditions, PlanNotice, Priority, ReasonCode, Shortage, Weekday,
} from "../types";

// 画面に出す日本語。ほかの言語は、この形（Messages）に合わせて書く。

const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];
const mealTimes: Record<MealTime, string> = { lunch: "昼", dinner: "夜" };
const kinds: Record<PanelConditions["kind"], string> = {
  any: "おまかせ", meat: "肉", fish: "魚", vegetable: "野菜", japanese: "和食", western: "洋食",
};
const priorityNames: Record<Priority, string> = { price: "価格", quality: "品質", ease: "手間" };
type EffortNames = Record<Effort, string>;

/** 重視するもの、手間の上限、受け取り方。選んでいないものは書かない */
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

/** 変えたあとの、価格と手間の差 */
const difference = ({ priceDiff, minutesDiff }: { priceDiff: number; minutesDiff: number }) => {
  const price = priceDiff === 0 ? "値段は同じ" : `${yen(Math.abs(priceDiff))}${priceDiff < 0 ? "安く" : "高く"}なり`;
  const minutes =
    minutesDiff === 0 ? "手間は変わりません" : `手間は${Math.abs(minutesDiff)}分${minutesDiff < 0 ? "減ります" : "増えます"}`;
  return `${price}${priceDiff === 0 ? "で" : ""}、${minutes}。`;
};
const tunings: Record<Priority, string> = { price: "安く", quality: "質を上げる", ease: "手間を減らす" };

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;
/** 1/4(月) */
const date = (day: DateString) => `${monthAndDay(day).join("/")}(${WEEKDAYS[weekdayOf(day)]})`;
const days = (list: Weekday[]) =>
  list.length === 7 ? "毎日" : summarizeDays(list, WEEKDAYS, "〜", "・");

const conditionDays = ({ lunchDays, dinnerDays }: Pick<PanelConditions, "lunchDays" | "dinnerDays">) =>
  [
    ...(lunchDays.length ? [`${days(lunchDays)}の昼`] : []),
    ...(dinnerDays.length ? [`${days(dinnerDays)}の夜`] : []),
  ].join("と");

export const ja = {
  /** 文と文の間に入れる文字 */
  sentenceGap: "",
  list: (items: string[]) => items.join("、"),
  yen,
  date,
  dateTime: (at: Date) => `${date(jstDate(at))} ${jstTime(at)}`,
  dayAndMeal: (day: DateString, meal: MealTime) => `${monthAndDay(day).join("/")} ${mealTimes[meal]}`,
  /** 月〜金の昼 */
  days: conditionDays,
  weekdays: WEEKDAYS,
  weekdayNames: WEEKDAYS.map((day) => `${day}曜`),
  /** 小さな曜日ボタンに出す文字 */
  weekdayButtons: WEEKDAYS,
  mealTimes,
  kinds,
  goals,

  app: { description: "近くのお店の食事を、1週間分まとめて予約できます。", language: "言語" },
  // メニューの日本語での名前は、まだ決まっていない
  nav: { label: "メイン", chat: "Chat", search: "Search", orders: "Orders", me: "My page" },

  login: {
    pageTitle: "はじめる",
    tape: "1週間分をまとめて予約",
    lead: "好みを一度教えると、近くのお店の食事から毎週の献立を組みます。",
    email: "メールアドレス",
    submit: "メールアドレスではじめる",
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
    pageTitle: "好み",
    title: "献立の好み",
    lead: "次に組む献立から使います。",
    lunchDays: "食べる日（昼）",
    dinnerDays: "食べる日（夜）",
    budget: "価格（1週間の予算）",
    effort: "手間（家でどこまでするか）",
    priorities: "特に重視するもの（いくつでも）",
    priorityNames: { price: "価格", quality: "品質", ease: "手間の少なさ" } as Record<Priority, string>,
    freshMethod: "できたての受け取り",
    methods: { pickup: "お店で受け取り", delivery: "配送" } as Record<Method, string>,
    allergens: "除くアレルゲン",
    moreAllergens: (count: number) => `ほかの${count}品目`,
    goal: "栄養の目標",
    area: "受け取るエリア",
    suggestions: "毎週のおすすめをチャットに出す",
    suggestionsNote: "好みに合わせて1週間分の食事を提案し、そのまま購入へ進める機能です。いつでも止められます。",
    submit: "保存する",
    noDays: "食べる日を、昼か夜から1日以上選んでください。",
    invalid: "保存できない項目がありました。ページを読み込み直して、もう一度選んでください。",
  },

  me: {
    account: "アカウント",
    guest: "ログインすると、ほかの端末でも同じ好みと会話を使えます。登録も同じボタンからできます。",
    login: "ログイン・登録",
    logOut: "ログアウト",
    preferences: "献立の好み",
    startInChat: "Chat で好みを答える",
    change: "好みを変える",
    none: "なし",
    weekly: "毎週のおすすめ",
    weeklyOn: "受け取る",
    weeklyOff: "受け取らない",
    days: "食べる日",
    budget: "1週間の予算",
    effort: "手間の上限",
    priorities: "重視するもの",
    allergens: "除くアレルゲン",
    goal: "栄養の目標",
    area: "受け取るエリア",
    freshMethod: "できたての受け取り",
  },

  /** はじめて開いたときの会話 */
  first: {
    greeting: "何を食べたいですか？",
    lead: "価格・品質・手間のバランスから、あなたに合う1週間の献立を提案し、そのまま購入へ進める機能です。",
    start: "1週間の献立を組む",
    ask: "どんなことができる？",
    about: "近くのお店の食事から、予算に合う1週間分の献立を組みます。除きたいアレルゲンは、お店が登録した情報をもとに外します。登録しなくても使い始められます。",
    cannotRead: "文章での依頼は、まだ読み取れません。代わりに、選んで答えてください。",
    intro: (count: number) => `献立を組む前に、${count}つだけ教えてください。あとから My page で変えられます。`,
    questions: {
      days: "いつ食べますか？",
      budget: "1週間の予算はどのくらいですか？",
      area: "どのエリアで受け取りますか？",
      effort: "家での手間は、どこまでかけられますか？",
      allergens: "除きたいアレルゲンはありますか？",
      weekly: "毎週のおすすめも、ここに出しますか？",
    },
    next: "次へ",
    noAllergens: "除くものはない",
    weeklyYes: "毎週受け取る",
    weeklyNo: "今回だけ",
    change: "変える",
    changeAnswer: (answer: string) => `「${answer}」を変える`,
    building: "献立を組んでいます…",
  },

  chat: {
    title: "Chat",
    chooseConditions: "条件を選ぶ",
    log: "会話",
    you: "あなた",
    empty: "操作パネルで食べる日や予算を選ぶと、食事をさがせます。",
    openPanel: "操作パネルを開く",
    editConditions: "条件を直す",
    placeholder: "変えたいこと、食べたいもの",
    send: "送る",
    privacy: "氏名や住所は書かないでください。",
    searching: "さがしています…",
    sending: "送っています…",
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
    budgets: { plan: "週の予算", items: "1品の予算" } as Record<PanelConditions["mode"], string>,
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
    changeExcluded: "（変更はMy page）",
    reset: "条件を戻す",
    submit: "この条件でさがす",
  },

  cards: {
    nextWeek: "来週のおすすめ",
    editMeal: (day: DateString, meal: MealTime, name: string) => `${date(day)}の${mealTimes[meal]}、${name}を変える`,
    editHint: "食事を押すと、中身を変えられます。",
    fresh: "できたて",
    /** 1食の作業時間の合計 */
    work: (minutes: number, cooking: boolean) => (cooking ? `加熱が必要、${minutes}分` : `温める、${minutes}分`),
    extras: (names: string[]) => `＋${names.join("、")}`,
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
      budget: "送料を入れると、週の予算を超えます。",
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
    confirmLater: "購入の確認は、まだ使えません。",
    reserve: (name: string, price: string) => `${name}を${price}で確認へ進む`,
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
        `${c.mode === "plan" ? "合計" : "1品"}${yen(c.budget)}まで`,
        ...conditionDetails(c, efforts),
        `料理は${kinds[c.kind]}`,
        `栄養は${goals[c.goal]}`,
      ].join("、"),
  },

  /** 1食の中身を変える画面 */
  meal: {
    title: (day: DateString, meal: MealTime) => `${WEEKDAYS[weekdayOf(day)]}曜の${mealTimes[meal]}`,
    level: "食事の種類",
    main: "主菜",
    complete: "食事",
    additions: "副菜と主食",
    optionWork: (minutes: number, cooking: boolean, storage: string) =>
      `${cooking ? "加熱" : "温める"}${minutes}分、${storage}`,
    storages: { ambient: "常温", chilled: "冷蔵", frozen: "冷凍" },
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

  /** チャットに出る、システムの文 */
  talk: {
    request: (c: PanelConditions, efforts: EffortNames) =>
      [
        conditionDays(c),
        `${c.mode === "plan" ? "1週間" : "1品"}${yen(c.budget)}まで`,
        ...conditionDetails(c, efforts),
        ...(c.kind === "any" ? [] : [kinds[c.kind]]),
        goalPhrases[c.goal],
      ].join("、") + `で${c.mode === "plan" ? "献立" : "商品"}をさがす`,
    plan: (weekStart: DateString, meals: MealTime[], count: number, budget: number) =>
      `${date(weekStart)}からの週の${meals.map((m) => `${mealTimes[m]}ごはん`).join("と")}を${count}食選びました。送料を入れて、予算の${yen(budget)}以内です。`,
    items: (weekStart: DateString, count: number) =>
      `${date(weekStart)}からの週に、条件に合う商品が${count}件ありました。`,
    noResult: "条件に合う食事が見つかりませんでした。",
    excluded: (names: string[]) => `${names.join("、")}を除いています。`,
    shortage: ({ missing, overBudget, extraBudget, budget, noOffer, noVariety, maxProviders }: Shortage) => [
      `${missing}食分が足りません。`,
      ...(overBudget === 0 ? []
        : extraBudget === null ? [`${overBudget}食分は、予算に収まる食事がありません。`]
        : [`予算をあと${yen(extraBudget)}増やして${yen(budget + extraBudget)}にすると、${overBudget}食増やせます。`]),
      ...(noOffer > 0 ? [`${noOffer}食分は、その日に食べられる食事がありません。`] : []),
      ...(noVariety > 0
        ? [`${noVariety}食分は、料理の種類が足りません（同じ料理は週1回、お店は週${maxProviders}つまでにしています）。`]
        : []),
    ],
    loosening: (hint: Loosening, efforts: EffortNames, unit: "食" | "件") =>
      hint.type === "effort" ? `手間の上限を「${efforts[hint.effort]}」にすると、${hint.count}${unit}増やせます。`
      : `受け取りを「どちらでも」にすると、${hint.count}${unit}増やせます。`,
    itemsHint: (hint: Exclude<ItemsHint, Loosening>) =>
      hint.type === "budget" ? `1品の予算を${yen(hint.price)}にすると見つかります。`
      : hint.type === "kind" ? `料理を「${kinds.any}」にすると、${hint.count}件見つかります。`
      : "選んだ日に食べられて、条件に合う商品が出ていません。",
    guide: "文章での依頼は、まだ読み取れません。操作パネルで条件を選ぶと、献立や商品をさがせます。",
  },
};

export type Messages = typeof ja;
