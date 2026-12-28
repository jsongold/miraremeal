import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { DateString, Effort, MealTime, PanelConditions, Weekday } from "../types";
import type { Messages } from "./ja";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const kinds = {
  any: "Any", meat: "Meat", fish: "Fish", vegetable: "Veggie", japanese: "Japanese", western: "Western",
};
/** 文の途中に書くとき。国の名前から来た語だけ、大文字のままにする */
const kindWord = (kind: PanelConditions["kind"]) =>
  kind === "japanese" || kind === "western" ? kinds[kind] : kinds[kind].toLowerCase();
const priorityNames = { price: "Price", quality: "Quality", ease: "Ease" };
const conditionDetails = ({ priorities, maxEffort, method }: PanelConditions, efforts: Record<Effort, string>) => [
  ...(priorities.length ? [`priority: ${priorities.map((p) => priorityNames[p].toLowerCase()).join(" and ")}`] : []),
  `effort up to “${efforts[maxEffort]}”`,
  ...(method === "pickup" ? ["pickup at the shop"] : method === "delivery" ? ["delivery"] : []),
];
const goals = { balance: "Balanced", protein: "Protein", salt: "Low salt", kcal: "Low cal" };
const goalPhrases = {
  balance: "well balanced", protein: "high in protein", salt: "low in salt", kcal: "low in calories",
};
const nutritionReasons = {
  balance: "Close to nutrition guide", protein: "Higher in protein", salt: "Lower in salt", kcal: "Lower in calories",
};

const yen = (amount: number) => `¥${amount.toLocaleString("en-US")}`;
const monthDay = (day: DateString) => {
  const [month, date] = monthAndDay(day);
  return `${MONTHS[month - 1]} ${date}`;
};
/** Mon, Jan 4 */
const date = (day: DateString) => `${WEEKDAYS[weekdayOf(day)]}, ${monthDay(day)}`;
const days = (list: Weekday[]) =>
  list.length === 7 ? "daily" : summarizeDays(list, WEEKDAYS, "–", ", ");
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

const difference = ({ priceDiff, minutesDiff }: { priceDiff: number; minutesDiff: number }) => {
  const price = priceDiff === 0 ? "Same price" : `${yen(Math.abs(priceDiff))} ${priceDiff < 0 ? "less" : "more"}`;
  const minutes =
    minutesDiff === 0 ? "same effort" : `${Math.abs(minutesDiff)} min ${minutesDiff < 0 ? "less" : "more"} work`;
  return `${price}, ${minutes}.`;
};
const mealNames: Record<MealTime, string> = { lunch: "lunch", dinner: "dinner" };

const conditionDays = ({ lunchDays, dinnerDays }: Pick<PanelConditions, "lunchDays" | "dinnerDays">) =>
  [
    ...(lunchDays.length ? [`${days(lunchDays)} lunch`] : []),
    ...(dinnerDays.length ? [`${days(dinnerDays)} dinner`] : []),
  ].join(" and ");

export const en: Messages = {
  sentenceGap: " ",
  list: (items) => items.join(", "),
  yen,
  date,
  dateTime: (at) => `${jstTime(at)} on ${date(jstDate(at))}`,
  // 幅の狭い列に出すので、2行に分ける
  dayAndMeal: (day, meal) => `${monthDay(day)}\n${meal}`,
  days: conditionDays,
  weekdays: WEEKDAYS,
  weekdayNames: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  weekdayButtons: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
  mealTimes: { lunch: "Lunch", dinner: "Dinner" },
  kinds,
  goals,

  app: { description: "Reserve a week of meals from shops near you.", language: "Language" },
  nav: { label: "Main", chat: "Chat", search: "Search", orders: "Orders", me: "My page" },

  login: {
    pageTitle: "Get started",
    tape: "Reserve a week at once",
    lead: "Tell us what you like once, and we build a weekly meal plan from shops near you.",
    email: "Email address",
    submit: "Continue with email",
    returning: "Already registered? Use the same button to log in.",
    devNote: "This is a temporary login for development. No email is sent.",
    sent: (email) => `We sent an email to ${email}. Open its link in this browser to log in.`,
    resend: "Send again",
    linkInvalid: "The link expired or was opened in a different browser. Please send a new email.",
    rateLimited: "Too many emails were sent. Please wait a while and try again.",
    notAllowed: "We are still testing, so we cannot send to this address yet.",
    sendFailed: "The email was not sent. Please try again.",
    emailMissing: "Enter your email address.",
    emailInvalid: "Enter an email address like name@example.com.",
  },

  preferences: {
    pageTitle: "Preferences",
    title: "Meal preferences",
    lead: "We use these from your next meal plan.",
    lunchDays: "Lunch days",
    dinnerDays: "Dinner days",
    budget: "Price (weekly budget)",
    effort: "Effort (what you do at home)",
    priorities: "What matters most (choose any)",
    priorityNames: { price: "Price", quality: "Quality", ease: "Less effort" },
    freshMethod: "How to get freshly made meals",
    methods: { pickup: "Pick up at the shop", delivery: "Delivery" },
    allergens: "Allergens to exclude",
    moreAllergens: (n) => `${n} more allergens`,
    goal: "Nutrition goal",
    area: "Pickup area",
    suggestions: "Show weekly suggestions in chat",
    suggestionsNote:
      "We suggest a week of meals that fit your preferences, and you can go on to buy them. You can turn this off at any time.",
    submit: "Save",
    noDays: "Choose at least one lunch or dinner day.",
    invalid: "Some choices could not be saved. Reload the page and choose again.",
  },

  me: {
    account: "Account",
    guest: "Log in to use the same preferences and chat on other devices. You can also sign up with this button.",
    login: "Log in or sign up",
    logOut: "Log out",
    preferences: "Meal preferences",
    startInChat: "Set your preferences in Chat",
    change: "Change preferences",
    none: "None",
    weekly: "Weekly suggestions",
    weeklyOn: "On",
    weeklyOff: "Off",
    days: "Days",
    budget: "Weekly budget",
    effort: "Most effort at home",
    priorities: "Matters most",
    allergens: "Excluded allergens",
    goal: "Nutrition goal",
    area: "Pickup area",
    freshMethod: "Freshly made meals",
  },

  first: {
    greeting: "What would you like to eat?",
    lead: "We suggest a week of meals that balances price, quality and effort for you, and you can go on to buy them.",
    start: "Plan my week",
    ask: "What can you do?",
    about:
      "I build a week of meals from shops near you, within your budget. I leave out allergens you choose, based on what the shops register. You can start without signing up.",
    cannotRead: "I cannot read written requests yet, so please choose your answers instead. ",
    intro: (n) => `Just ${n} questions before I build your plan. You can change your answers later in My page.`,
    questions: {
      days: "When will you eat?",
      budget: "What is your budget for the week?",
      area: "Which area will you pick up in?",
      effort: "How much are you happy to do at home?",
      allergens: "Any allergens to exclude?",
      weekly: "Would you like a suggestion here every week?",
    },
    next: "Next",
    noAllergens: "Nothing to exclude",
    weeklyYes: "Yes, every week",
    weeklyNo: "Just this once",
    change: "Change",
    changeAnswer: (answer) => `Change “${answer}”`,
    building: "Building your meal plan…",
  },

  chat: {
    title: "Chat",
    chooseConditions: "Set conditions",
    log: "Conversation",
    you: "You",
    empty: "Open the search panel and choose days and a budget to find meals.",
    editConditions: "Edit conditions",
    openPanel: "Open search panel",
    placeholder: "What would you like?",
    send: "Send",
    privacy: "Please do not write your name or address.",
    searching: "Searching…",
    sending: "Sending…",
    networkError: "Could not connect. Please try again.",
    invalidConditions: "We cannot search with these conditions. Choose again in the search panel.",
    searchFailed: "The search failed. Please try again.",
    textLength: (max) => `Write between 1 and ${max} characters.`,
    sendFailed: "Your message was not sent. Please try again.",
    cannotDismiss: "This suggestion cannot be skipped.",
    dismissFailed: "Could not skip this week. Please try again.",
    tuning: "Adjusting…",
    changeFailed: "Could not make the change. Please try again.",
  },

  panel: {
    title: "Search panel",
    close: "Close search panel",
    mode: "Find",
    days: "Days",
    modes: { plan: "Week plan", items: "Single" },
    daysFor: (meal) => (meal === "lunch" ? "Lunch days" : "Dinner days"),
    budgets: { plan: "Per week", items: "Per item" },
    priorities: "Priority",
    priorityNames,
    effort: "Effort limit",
    kind: "Food",
    goal: "Nutrition",
    method: "Receive",
    methods: { any: "Either", pickup: "Pickup", delivery: "Delivery" },
    more: (names) => `More: ${names.join(", ")}`,
    less: (names) => `Hide: ${names.join(", ")}`,
    excluded: (names) => `Excluded allergens: ${names.join(", ") || "none"} `,
    changeExcluded: "(change in My page)",
    reset: "Reset",
    submit: "Search",
  },

  cards: {
    nextWeek: "Suggestions for next week",
    editMeal: (day, meal, name) => `Change ${date(day)} ${mealNames[meal]}, ${name}`,
    editHint: "Tap a meal to change what is in it.",
    fresh: "Freshly made",
    work: (minutes, cooking) => (cooking ? `Needs cooking, ${minutes} min` : `Reheat, ${minutes} min`),
    extras: (names) => `+ ${names.join(", ")}`,
    noStaple: "No rice or bread included",
    cookingSteps: "How to cook meals that need cooking",
    cookThrough: "Cook the main dish through to the center.",
    minutesTotal: "Work at home",
    minutesOfWeek: (minutes) => (minutes === 0 ? "None" : `${minutes} min a week`),
    shipping: "Delivery fee",
    noShipping: "None",
    deliveries: "How you get it",
    delivery: (at, provider, fee) => `Delivered from ${at}, ${provider} (fee ${yen(fee)})`,
    pickupOnDay: "Freshly made meals: pick up at the shop on the day",
    tune: "Adjust",
    tunings: { price: "Cheaper", quality: "Better", ease: "Less work" },
    save: "Save",
    saved: "Saved. Press to remove",
    notice: (notice, name) => {
      if (!("found" in notice)) return notice.action === "save" ? "Saved. Prices and stock are not reserved." : "Removed from saved.";
      if (!notice.found) return "Nothing further fits your budget and effort limit.";
      const slot = `${date(notice.date)} ${mealNames[notice.mealTime]}`;
      return notice.action === "remove"
        ? `Removed ${slot}. ${difference(notice)}`
        : `Changed ${slot} to ${name}. ${difference(notice)}`;
    },
    failures: {
      stale: "This plan was updated or skipped. Reload the page.",
      unavailable: "A meal can no longer be ordered or does not match your preferences. Change or remove it.",
      last: "The last meal cannot be removed.",
      budget: "With delivery fees, this goes over your weekly budget.",
      providers: "This uses more shops than allowed in one week.",
      repeat: "The same dish is already in this week.",
      frozen: "This goes over the weekly limit for frozen meals.",
      stock: "There is not enough stock.",
    },
    suggestionFrom: (weekStart) => `Week of ${monthDay(weekStart)}`,
    newPlan: "New meal plan",
    items: "Items found",
    itemCount: (n) => count(n, "item"),
    planSummary: (n, total) => `${count(n, "meal")}, ${yen(total)}`,
    startsOn: (day) => `From ${date(day)}`,
    average: (kcal, protein, salt) => `Average per meal: ${kcal} kcal, ${protein} g protein, ${salt} g salt`,
    orderUntil: (at) => `Reserve by ${at} (Japan time).`,
    orderClosed: "Reservations are closed.",
    confirm: "Review order",
    confirmLater: "Order review is not available yet.",
    reserve: (name, price) => `Reserve ${name} for ${price}`,
    pickupAt: (day, meal) => `Pick up at the shop, ${date(day)} ${mealNames[meal]}`,
    deliveredAt: (at) => `Delivered from ${at}`,
    dismiss: "Skip this week",
    dismissing: "Skipping…",
    dismissed: "Skipped",
    superseded: "Replaced by a newer suggestion",
    reason: (reason, { kind, goal }) =>
      reason === "kind" ? `Matches your choice: ${kindWord(kind)}`
      : reason === "nutrition" ? nutritionReasons[goal]
      : { price: "Lower price", quality: "Eaten soon after it arrives", ease: "Little work" }[reason],
    conditions: (c, efforts) =>
      [
        conditionDays(c),
        `up to ${yen(c.budget)} ${c.mode === "plan" ? "in total" : "per item"}`,
        ...conditionDetails(c, efforts),
        `food: ${kindWord(c.kind)}`,
        `nutrition: ${goals[c.goal].toLowerCase()}`,
      ].join(", "),
  },

  meal: {
    title: (day, meal) => `${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} ${mealNames[meal]}`,
    level: "Type of meal",
    main: "Main dish",
    complete: "Meal",
    additions: "Side and staple",
    optionWork: (minutes, cooking, storage) => `${cooking ? "Cook" : "Reheat"} ${minutes} min, ${storage}`,
    storages: { ambient: "room temperature", chilled: "refrigerated", frozen: "frozen" },
    limited: "Types you cannot choose are over your effort limit or not available for this day.",
    totals: { price: "Price", minutes: "Work", protein: "Protein", salt: "Salt" },
    minutes: (n) => (n === 0 ? "None" : `${n} min`),
    compare: (change) => `Compared with your current plan: ${difference(change)}`,
    same: "This is the same as your current plan.",
    noBetter: "Nothing further fits your budget and effort limit.",
    submit: "Use this meal",
    submitting: "Changing…",
    remove: "Remove this meal",
    failed: "Could not change the meal. Please try again.",
  },

  talk: {
    request: (c, efforts) =>
      `Find ${c.mode === "plan" ? "a meal plan" : "single items"}: ` +
      [
        conditionDays(c),
        `up to ${yen(c.budget)} ${c.mode === "plan" ? "a week" : "per item"}`,
        ...conditionDetails(c, efforts),
        ...(c.kind === "any" ? [] : [kindWord(c.kind)]),
        goalPhrases[c.goal],
      ].join(", "),
    plan: (weekStart, meals: MealTime[], n, budget) =>
      `Here ${n === 1 ? "is" : "are"} ${count(n, "meal")} (${meals.join(" and ")}) for the week of ${monthDay(weekStart)}, within your ${yen(budget)} budget including delivery.`,
    items: (weekStart, n) =>
      `${count(n, "item")} ${n === 1 ? "fits" : "fit"} your conditions in the week of ${monthDay(weekStart)}.`,
    noResult: "No meals fit your conditions.",
    excluded: (names) => `Excluded allergens: ${names.join(", ")}.`,
    shortage: ({ missing, overBudget, extraBudget, budget, noOffer, noVariety, maxProviders }) => [
      `${count(missing, "meal")} could not be filled.`,
      ...(overBudget === 0 ? []
        : extraBudget === null ? [`For ${overBudget}, nothing fits the budget.`]
        : [`Raising the budget by ${yen(extraBudget)} to ${yen(budget + extraBudget)} adds ${count(overBudget, "meal")}.`]),
      ...(noOffer > 0 ? [`For ${noOffer}, no meal is available on that day.`] : []),
      ...(noVariety > 0
        ? [`For ${noVariety}, there are not enough different dishes (each dish once a week, up to ${maxProviders} shops a week).`]
        : []),
    ],
    loosening: (hint, efforts, unit) => {
      const gain = count(hint.count, unit === "食" ? "meal" : "item");
      return hint.type === "effort" ? `Raising the effort limit to “${efforts[hint.effort]}” adds ${gain}.`
        : `Setting receive to “Either” adds ${gain}.`;
    },
    itemsHint: (hint) =>
      hint.type === "budget" ? `Items are available from ${yen(hint.price)} each.`
      : hint.type === "kind" ? `Setting food to “${kinds.any}” finds ${count(hint.count, "item")}.`
      : "No matching item can be eaten on the days you chose.",
    guide: "We cannot read written requests yet. Choose conditions in the search panel to find meals.",
  },
};
