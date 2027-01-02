import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { Reaction } from "../inbox";
import type { PreferenceName } from "@/app/me/preference-form";
import type { Address, AddressField } from "../address-fields";
import type { DishProblem } from "../checkout";
import type { DraftFailure } from "../order-draft";
import type { RightStatus } from "../order-views";
import type { ReviseFailure } from "../proposals";
import type { SearchQuery } from "../search";
import type {
  DateString, FoodType, Method, NutritionGoal, Offer, PlanNotice, Priority,
  Weekday,
} from "../types";

// Japanese text for the UI. Other languages follow this shape (Messages).

const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];
const kinds: Record<FoodType, string> = {
  meat: "肉", fish: "魚", vegetable: "野菜", japanese: "和食", western: "洋食",
};
const storages: Record<Offer["storageId"], string> = { ambient: "常温", chilled: "冷蔵", frozen: "冷凍" };

const goals: Record<NutritionGoal, string> = {
  balance: "バランス", protein: "たんぱく質", salt: "塩分", kcal: "カロリー",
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

export const ja = {
  /** What goes between sentences */
  sentenceGap: "",
  list: (items: string[]) => items.join("、"),
  yen,
  date,
  dateTime,
  monthDay: (day: DateString) => monthAndDay(day).join("/"),
  /** Monday to Friday, and so on */
  days,
  weekdays: WEEKDAYS,
  weekdayNames: WEEKDAYS.map((day) => `${day}曜`),
  /** Text for the small day buttons */
  weekdayButtons: WEEKDAYS,
  kinds,
  goals,

  app: {
    notFound: "ページが見つかりません",
    notFoundLead: "リンクが古いか、商品の提供が終わっています。",
    forbidden: "このページを開けるアカウントではありません", forbiddenLead: "お店や運営として登録したアカウントでログインしてください。", otherLogin: "別のアカウントでログイン",
    toHome: "トップへ戻る",
    broken: "表示できませんでした",
    brokenLead: "少し待ってから、もう一度試してください。",
    retry: "もう一度試す",
    description: "近くのお店の食事を、1週間分まとめて予約できます。", language: "言語",
  },
  // The Japanese names of the menu tabs are not decided yet
  nav: { label: "メイン", home: "トップへ戻る", chat: "受信箱", search: "Search", orders: "Orders", me: "My page" },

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
      goal: "栄養の目標", area: "受け取るエリア",
    } as Record<PreferenceName, string>,
    priorityNames: { price: "価格", quality: "品質", ease: "手間の少なさ" } as Record<Priority, string>,
    moreAllergens: (count: number) => `ほかの${count}品目`,
    /** Where the picker needs more than the name of the row */
    pickerTitles: { days: "毎週の食べる日" } as Partial<Record<PreferenceName, string>>,
    done: "完了",
    noAllergens: "除くものはない",
    notAnswered: "まだ選んでいません",
    noPriorities: "特にない",
    upTo: (amount: number) => `${yen(amount)}まで`,
    atMost: (meals: number, total: number) => `${meals}食で最大${yen(total)}。送料は別です。`,
    followNote: "変えると、受信箱のおまかせも変わります。Orders の品は変わりません。",
    noDays: "食べる日を1日以上選んでください。",
    invalid: "保存できない項目がありました。ページを読み込み直して、もう一度選んでください。",
    failed: "保存できませんでした。もう一度試してください。",
  },

  me: {
    account: "アカウント",
    guest: "ログインすると、ほかの端末でも同じ好みと献立を使えます。登録も同じボタンからできます。",
    login: "ログイン・登録",
    logOut: "ログアウト",
    preferences: "献立の好み",
    leaveOut: "食べられないもの",
    none: "なし",
    done: "完了",
    answerFirst: "確認の前に選んでください。なければ「なし」を押してください。",
    support: "問い合わせ",
  },

  /** Messages from the app, and the answers to them */
  inbox: {
    notices: {
      pickup: (d: Record<string, string>, span: string) => `${d.name}の受け取りは${span}、${d.provider}です。`,
      changed: (d: Record<string, string>) => `注文した${d.name}のアレルゲンが変わりました。${d.before || "なし"}から${d.after || "なし"}になりました。`,
      refunded: (d: Record<string, string>) => `${d.name}は提供できなくなりました。${d.amount}円を返金しました。`,
      sold: (d: Record<string, string>) => `${d.name}がリセールで売れました。${d.amount}円が残高に入りました。`,
      unsold: (d: Record<string, string>) => `${d.name}はリセールで売れませんでした。`,
    },
    react: "反応する",
    reactions: { good: "いいね", love: "大好き", yum: "おいしそう", hmm: "うーん", bad: "好みではない" } as Record<Reaction, string>,
    unread: (n: number) => `新着${n}件`,
  },

  chat: {
    title: "受信箱",
    nothing: "今の条件で注文できる食事が見つかりません",
    networkError: "通信できませんでした。もう一度試してください。",
    changeFailed: "変えられませんでした。もう一度試してください。",
  },

  /** The set of dishes the app picks, and its messages */
  plan: {
    suggestion: "おまかせ",
    another: "別の提案を見る",
    toSettings: "My page で好みを変える",
    onlyWay: (way: string) => `受け取り方は「${way}」だけです。Search で変えられます。`,
    count: (count: number) => `${count}品`,
    /** Orders already has some dishes */
    rest: (count: number) => `あと${count}品`,
    details: (name: string) => `くわしく: ${name}`,
    noOther: "今の条件では、ほかの組み合わせがありません。",
    order: (count: number) => `${count}品を Orders に入れる`,
    setChanged: "品が変わりました。もう一度確かめてください。",
    complete: "1週間分の品が、Orders にそろっています。",
    toOrders: "Orders を見る",
    /** only names what was chosen in Search, if anything */
    intro: (count: number, amount: number, only: string) => `${only && `${only}から、`}1食${yen(amount)}までで、${count}品選びました。`,
    fromAll: "絞り込みなしで選び直す",
    shipping: (fee: number) => (fee === 0 ? "送料はかかりません。" : `送料は別に${yen(fee)}です。`),
    deadline: (at: string) => `Orders の品は、${at}までに注文してください。`,
    /** What is left out. null when not answered yet */
    leftOut: (names: string[] | null) =>
      names === null ? "アレルゲン: 未設定" : names.length > 0 ? `除外: ${names.join("、")}` : "アレルゲン: 除くものなし",
    missing: (count: number) => `あと${count}品は、条件に合う品がありません。`,
    toCurrent: "今のおすすめを見る",
  },

  cards: {
    suggested: "おすすめの注文",
    withShipping: (fee: number) => (fee === 0 ? "送料はかかりません。" : `送料${yen(fee)}を含みます。`),
    editMeal: (name: string) => `${name}を変える`,
    empty: "空いています",
    fresh: "できたて",
    /** Total work for one meal */
    work: (minutes: number, cooking: boolean) => (cooking ? `加熱が必要、${minutes}分` : `温める、${minutes}分`),
    noStaple: "主食は含まれません",
    cookThrough: "主菜は中心まで火を通してください。",
    shipping: "送料",
    tune: "調整する",
    tunings,
    save: "保存する",
    saved: "保存中。押すと保存から外します",
    notice: (notice: PlanNotice, name: string) => {
      if (!("found" in notice)) return notice.action === "save" ? "保存しました。価格と在庫は確保されていません。" : "保存から外しました。";
      if (!notice.found) return "予算と手間の上限の中では、これ以上はありません。";
      return notice.action === "remove"
        ? `${notice.dish ?? "1食"}を外しました。${difference(notice)}`
        : `${name}に変えました。${difference(notice)}`;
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
    planSummary: (count: number, total: number) => `${count}食 ${yen(total)}`,
    orderUntil: (at: string) => `${at}まで予約できます。`,
    orderClosed: "予約の受付は終わりました。",
    confirm: "確認へ進む",
    dismissed: "見送りました",
    superseded: "新しい提案に変わりました",
  },

  /** The screen for changing what is in a meal */
  meal: {
    change: "食事を変える",
    level: "食事の種類",
    main: "主菜",
    complete: "食事",
    additions: "副菜と主食",
    optionWork: (minutes: number, cooking: boolean, storage: string) =>
      `${cooking ? "加熱" : "温める"}${minutes}分、${storage}`,
    storages,
    limited: "選べない種類は、手間の上限を超えるか、受け取れる品がありません。",
    totals: { price: "価格", minutes: "手間", protein: "たんぱく質", salt: "食塩相当" },
    minutes: (n: number) => (n === 0 ? "なし" : `${n}分`),
    compare: (change: { priceDiff: number; minutesDiff: number }) => `今の献立と比べて、${difference(change)}`,
    same: "今の献立と同じ内容です。",
    noBetter: "予算と手間の上限の中では、これ以上はありません。",
    submit: "この食事にする",
    submitting: "変えています…",
    remove: "この食事を外す",
    failed: "変えられませんでした。もう一度試してください。",
  },

  /** Opened from the search bar: words, or a chat */
  find: {
    open: "料理をさがす",
    placeholder: "料理名、お店",
    recent: "最近の検索",
    forget: "消す",
    /** The words and every condition */
    clearAll: "すべて外す",
    liked: "いいねした料理",
    recommended: "おすすめ",
    more: "くわしい条件",
    /** The conditions in use, on the bar */
    chosen: (names: string[]) => (names.length > 2 ? `${names[0]} ほか${names.length - 1}` : names.join("・")),
  },

  search: {
    title: "Search",
    results: "商品",
    foods: "食べ物の種類",
    fields: { level: "加工の段階", price: "1食の上限" },
    any: "指定しない",
    names: {
      effort: "手間", minutes: "作業時間", storage: "保存", kcal: "エネルギー",
      protein: "たんぱく質", salt: "食塩相当",
    },
    receive: "受け取り方",
    methods: { pickup: "店舗", delivery: "配送" } as Record<Method, string>,
    upTo: (value: string) => `${value}まで`,
    atLeast: (value: string) => `${value}以上`,
    minutes: (n: number) => (n === 0 ? "0分" : `${n}分`),
    count: (n: number) => `${n}件`,
    sort: "並べ方",
    sorts: {
      ease: "手間が少ない順", price: "安い順", protein: "たんぱく質が多い順", kcal: "エネルギーが少ない順", salt: "食塩が少ない順",
    } as Record<SearchQuery["sort"], string>,
    /** null if never answered */
    excluded: (names: string[] | null) => names ? `除外: ${names.join("、") || "なし"}` : "アレルゲン: 未設定",
    empty: "今、注文できる商品がありません。",
    noMatch: "条件に合う商品がありません。",
    clear: "絞り込みを外す",
    like: (name: string) => `${name}をいいね`,
    toOrders: "Orders を見る",
    /** On the banner */
    start: "1週間のごはん、\nまとめて決めよう",
    toChat: "おまかせを見る",
    week: (done: number, days: number) => (done < days ? `${days}日のうち${done}日が\n決まりました` : "1週間分が\nそろいました"),
    both: "すべて",
    nearby: {
      title: "近い場所",
      use: "現在地を使う",
      states: {
        ask: "近いお店の順に出します。現在地は端末の外に送りません。",
        locating: "現在地を調べています…",
        denied: "位置情報が許可されていません。ブラウザの設定で許可してから、もう一度押してください。",
        failed: "現在地が分かりませんでした。もう一度試してください。",
      },
      none: "近くに、受け取れるお店がありません。",
      distance: (meters: number) => (meters < 995 ? `${Math.max(10, Math.round(meters / 10) * 10)}m` : `${(meters / 1000).toFixed(1)}km`),
    },
    seeAll: (name: string) => `${name}をすべて見る`,
    showResults: (n: number) => `${n}件を見る`,
  },
  item: {
    back: "戻る",
    work: ({ level, homeMinutes, needsCooking, storageId }: Offer) =>
      level === 4 ? "できたて" : `${needsCooking ? "加熱" : "温める"}${homeMinutes}分、${storages[storageId]}`,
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
    noAllergens: "情報未登録",
    allergensNone: "なし",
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
    unregistered: "アレルゲンの情報が未登録です。除くアレルゲンを設定している間は、献立に入れられません。",
    closed: "この商品の注文は締め切られました。",
    soldOut: "この商品は売り切れました。",
    like: "いいね",
    close: "閉じる",
  },

  orders: {
    number: (number: string) => `注文番号 ${number}`,
    pickup: {
      open: "受け取りのQRを出す", title: "受け取り", number: "受取番号", show: "お店でこの画面を見せてください。",
      share: "代わりの人に送る", shared: "リンクをコピーしました", shareNote: "このリンクを持つ人は、代わりに受け取れます。",
      place: (shop: string, address: string) => `${shop} ${address}`,
      allergens: (names: string) => `アレルゲン ${names || "なし"}`, cook: "食べる前に、中心まで加熱してください。",
      states: {
        received: "受け取り済みです。", sold: "リセールで売れたため、このQRは使えません。", refunded: "返金されたため、このQRは使えません。",
        expired: "期限が切れたため、受け取れません。", on_sale: "リセールに出している間は、受け取れません。",
      } as Partial<Record<RightStatus, string>>,
    },
    title: "Orders",
    views: { decide: "日を決める", ordered: "注文済み", calendar: "カレンダー" },
    view: "表示",
    byEating: "食べる日で見る",
    byReceiving: "受け取る日で見る",
    noOrders: "注文した食事はありません。",
    orderLater: "注文と支払いは、まだ使えません。",
    span: (from: DateString, to: DateString) => `${monthAndDay(from).join("/")}〜${monthAndDay(to).join("/")}`,
    window: (from: Date, to: Date) => `${dateTime(from)}〜${jstTime(to)}`,
    from: (provider: string, method: Method) => (method === "delivery" ? `${provider}から配送` : `${provider}で受け取り`),
    eatAt: (day: DateString) => `${date(day)}に食べる`,
    keep: { ambient: "常温で保存", chilled: "冷蔵庫へ", frozen: "冷凍庫へ" } as Record<Offer["storageId"], string>,
    consumeBy: (at: string) => `期限 ${at}`,
    cookingSteps: "加熱が必要です。仕上げ方を見る",
    dayTotal: (kcal: number, protein: number, salt: string) =>
      `この日の合計 ${kcal}kcal、たんぱく質${protein}g、食塩相当${salt}g`,
    weekTotal: (count: number, price: string, work: string) => `${count}品 ${price}、家での手間 ${work}`,
    work: (minutes: number) => (minutes === 0 ? "なし" : `${minutes}分`),
    status: {
      valid: "注文済み", shipped: "発送済み", on_sale: "リセール中", received: "受け取り済み", sold: "リセール済み",
      expired: "失効", refunded: "返金済み", saved: "注文前",
    } as Record<RightStatus | "saved", string>,
    /** Short enough for a calendar day */
    shortStatus: {
      valid: "注文済", shipped: "発送済", on_sale: "出品中", received: "済み", sold: "売れた", expired: "失効",
      refunded: "返金", saved: "注文前",
    } as Record<RightStatus | "saved", string>,
    editor: "食べる日の編集",
    dayToEdit: "編集する日",
    fold: "編集を閉じる",
    unfold: "編集を開く",
    move: "移す",
    moveWhere: "移す先の日を選んでください。",
    tapToAdd: "料理を押すと、この日に入ります。",
    likes: "いいねした品",
    dish: (name: string, price: number, times: number) => `${name} ${yen(price)}${times > 0 ? `、この日に${times}つ` : ""}`,
    noLikes: "いいねした品が、ここに並びます。",
    /** Why a dish is greyed out, short enough for a tile */
    only: { pickup: "店舗のみ", delivery: "配送のみ" } as Record<Method, string>,
    onlyWhy: { pickup: "店舗で受け取る品です。今の条件は配送だけです。", delivery: "配送で届く品です。今の条件は店舗だけです。" } as Record<Method, string>,
    include: { pickup: "店舗も含める", delivery: "配送も含める" } as Record<Method, string>,
    excludedWhy: (names: string) => `除いているアレルゲン（${names}）を含むので、選べません。`,
    unregistered: { short: "情報未登録", why: "アレルゲンの情報が未登録です。除くアレルゲンを設定している間は、選べません。" },
    misfits: (count: number) => `合わない${count}品を替えるか外してください。`,
    undo: "元に戻す",
    auto: "自動",
    placeAll: "自動で並べる",
    andMore: (count: number) => `ほか${count}品`,
    dayWith: (day: DateString, names: string) => `${date(day)}${names ? `、今は${names}` : ""}`,
    takeOut: (name: string) => `${name}を注文から外す`,
    takeOne: (name: string) => `${name}を1つ減らす`,
    cannotOrder: "注文できません",
    previousWeek: "前の週にする",
    nextWeek: "次の週にする",
    placed: (count: number) => `${count}品`,
    total: (total: number) => `合計 ${yen(total)}`,
    shipping: (fee: number) => (fee === 0 ? "送料なし" : `送料 ${yen(fee)}`),
    /** null if never answered */
    allergens: (names: string[] | null) =>
      names === null ? "アレルゲン: 未設定" : names.length === 0 ? "除くアレルゲン: なし" : `除外: ${names.join("、")}`,
    failures: {
      stale: "内容が変わっていました。もう一度試してください。",
      unavailable: "今は注文できない品があります。",
      noDay: "空いている日に合う品がありません。",
    } as Record<DraftFailure, string>,
    changeFailed: "変えられませんでした。もう一度試してください。",
    toSearch: "Search で探す",
    toPlan: "受信箱のおまかせを見る",
    plans: "保存した献立",
    usePlan: "この献立を入れる",
    planTitle: (from: DateString, to: DateString, count: number) =>
      from === to ? `${date(from)}、${count}品` : `${date(from)}〜${date(to)}、${count}品`,
    remove: "外す",
    removeNamed: (name: string) => `${name}を保存から外す`,
    saveFailed: "保存を変えられませんでした。もう一度試してください。",
    month: (year: number, month: number) => `${year}年${month}月`,
    previous: "前の月",
    next: "次の月",
    nothing: "この日の予定はありません。",
    none: "予定なし",
    until: (at: string) => `まだ注文していません。${at}まで注文できます。`,
    closed: "まだ注文していません。注文は締め切られました。",
  },

  resale: {
    open: "リセールの食事を見る", title: "リセール", intro: "ほかの人が食べられなくなった食事です。買った値段のまま受け取れます。", none: "今、リセールの食事はありません。",
    credit: (amount: string) => `リセールの残高 ${amount}。残高は、まだ支払いに使えません。`,
    offer: "リセールに出す", ask: (amount: string) => `売れると、手数料を引いた${amount}が残高に入ります。売れるまでは、あなたの食事のままです。出している間は受け取れません。`,
    confirm: "出す", cancel: "やめる", withdraw: "リセールを取り下げる",
    closes: (at: string) => `${at}まで買えます`, buy: "内容を見て買う",
    failures: { off: "この食事はリセールに出せません。", closed: "リセールの締切を過ぎました。", gone: "この食事の状態が変わりました。読み直してください。", busy: "今、ほかの人が支払っています。少し待ってください。", failed: "できませんでした。もう一度試してください。" },
  },

  checkout: {
    title: "購入の確認",
    back: "戻る",
    toOrders: "Orders を開く",
    count: (count: number) => `${count}品`,
    seller: (name: string) => `販売者 ${name}`,
    receive: (method: Method, span: string) => (method === "delivery" ? `${span}に配送` : `${span}にお店で受け取り`),
    allergens: (names: string) => (names ? `アレルゲン ${names}` : "アレルゲン 情報未登録"),
    problems: {
      excluded: "注文できません。除いているアレルゲンを含みます。",
      unregistered: "注文できません。アレルゲンの情報が未登録です。",
      receive: "注文できません。選んだ受け取り方では受け取れません。",
      day: "注文できません。この日には食べられません。",
      closed: "注文できません。締め切りを過ぎました。",
      soldOut: "注文できません。在庫が足りません。",
      area: "注文できません。今の受取エリアでは受け取れません。",
    } as Record<DishProblem, string>,
    blocked: "注文できない品があります。その食事を替えるか、外してください。",
    /** Names the day the item is really for */
    wrongDay: (day: DateString, dish: Offer) =>
      dish.level === 4
        ? `注文できません。${date(day)}の分がありません。この品は${date(dish.pickupDate)}の分です。`
        : `注文できません。${date(day)}は、まだ受け取る前です。`,
    replacements: "代わりの食事",
    noReplacement: "代わりに選べる食事がありません。",
    replace: "これにする",
    replaceWith: (name: string) => `代わりに${name}にする`,
    fix: "戻って変える",
    gone: (count: number) => `お店が提供をやめたため、${count}品が外れます。`,
    changed: (before: string, after: string) => `献立を組んだあとに、内容が変わりました。合計は${before}から${after}になります。`,
    reprice: "今の内容で確認し直す",
    duplicate: (day: DateString) => `${date(day)}には、もう注文した食事があります。`,
    subtotal: "商品の合計",
    total: "支払う額",
    orderBy: (at: string) => `${at}までに注文してください。価格と在庫は、まだ確保されていません。`,
    payWhen: "代金は、「同意して支払う」を押したときに支払います。",
    noCancel: "支払ったあとのキャンセルと返金はできません。",
    resale: (days: number) =>
      `店で受け取る前か、発送の準備が始まる前なら、リセールに出せます。売れると、手数料を引いた額が${days}日有効な残高になります。残高は、まだ支払いに使えません。`,
    expires: "お店で受け取らなかった食事は、期限が切れると失効します。",
    outside: "代金は、店頭の現金か、運営が案内する銀行振込で払ってください。",
    pay: (total: string) => `同意して支払う ${total}`,
    mock: "実際の支払いは行われません。",
    outcome: "支払いの結果（ローカル環境だけの表示）",
    outcomes: { success: "成功", failure: "失敗", pending: "確認中" },
    payFailures: {
      changed: "内容が変わりました。もう一度確かめてください。", soldOut: "在庫が足りなくなりました。内容を確かめてください。",
      failed: "支払いを始められませんでした。もう一度試してください。",
    },
    result: {
      paid: "注文が確定しました", failed: "支払いができませんでした", pending: "支払いを確認しています",
      paidNote: "受け取りの日時は、注文済みで確かめられます。", failedNote: "注文は確定していません。代金もかかりません。",
      pendingNote: "確認が終わると、注文が確定します。それまで数は確保しています。",
      toOrdered: "注文済みを見る", retry: "もう一度支払う", notice: { success: "成功の通知を受け取る", failure: "失敗の通知を受け取る" },
    },
    stale: "この献立は、新しくなったか、見送り済みです。Orders で今の内容を確かめてください。",
    noPreferences: "除くアレルゲンを確かめるため、先に My page で好みを選んでください。",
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
};

export type Messages = typeof ja;
