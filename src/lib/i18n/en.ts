import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { DateString, Effort, MealTime, PanelConditions, Weekday } from "../types";
import type { Messages } from "./ja";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const kinds = {
  any: "Any", meat: "Meat", fish: "Fish", vegetable: "Veggie", japanese: "Japanese", western: "Western",
};
/** For use within a sentence. Only words from country names keep their capital */
const kindWord = (kind: PanelConditions["kind"]) =>
  kind === "japanese" || kind === "western" ? kinds[kind] : kinds[kind].toLowerCase();
const priorityNames = { price: "Price", quality: "Quality", ease: "Ease" };
const conditionDetails = ({ priorities, maxEffort, method }: PanelConditions, efforts: Record<Effort, string>) => [
  ...(priorities.length ? [`priority: ${priorities.map((p) => priorityNames[p].toLowerCase()).join(" and ")}`] : []),
  `effort up to “${efforts[maxEffort]}”`,
  ...(method === "pickup" ? ["pickup at the shop"] : method === "delivery" ? ["delivery"] : []),
];
const storages = { ambient: "room temperature", chilled: "refrigerated", frozen: "frozen" };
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
const dateTime = (at: Date) => `${jstTime(at)} on ${date(jstDate(at))}`;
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
  dateTime,
  // Split into two lines to fit a narrow column
  dayAndMeal: (day, meal) => `${monthDay(day)}\n${meal}`,
  days: conditionDays,
  weekdays: WEEKDAYS,
  weekdayNames: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  weekdayButtons: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
  mealTimes: { lunch: "Lunch", dinner: "Dinner" },
  kinds,
  goals,

  app: {
    notFound: "Page not found",
    notFoundLead: "The link is old, or the item is no longer offered.",
    toChat: "Open Plan",
    broken: "This page could not be shown",
    brokenLead: "Please wait a moment and try again.",
    retry: "Try again",
    description: "Reserve a week of meals from shops near you.", language: "Language",
  },
  nav: { label: "Main", chat: "Plan", search: "Search", orders: "Orders", me: "My page" },

  login: {
    pageTitle: "Get started",
    headline: "A week of meals\nfrom shops near you.",
    email: "Email address",
    submit: "Send login link",
    orderTitle: "Sign up",
    orderLead: "You need to sign up to order. The plan you chose stays as it is.",
    submitOrder: "Sign up and review the order",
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
    names: {
      allergens: "Excluded allergens", days: "Days", budget: "Budget per meal", effort: "Effort limit",
      priorities: "Matters most", goal: "Nutrition goal", freshMethod: "Freshly made meals", area: "Pickup area",
      weekly: "Weekly suggestions",
    },
    priorityNames: { price: "Price", quality: "Quality", ease: "Less effort" },
    methods: { pickup: "Pick up at the shop", delivery: "Delivery" },
    moreAllergens: (n) => `${n} more allergens`,
    weeklyYes: "Yes, every week",
    weeklyNo: "No, thanks",
    suggestionsNote:
      "We suggest a week of meals that fit your preferences, and you can go on to buy them. You can turn this off at any time.",
    title: "Meal preferences",
    close: "Close preferences",
    pickerTitles: { days: "Days you eat, every week" },
    done: "Done",
    noAllergens: "Nothing to exclude",
    noPriorities: "Nothing in particular",
    upTo: (amount) => `Up to ${yen(amount)}`,
    atMost: (meals, total) => `At most ${yen(total)} for ${count(meals, "meal")}, plus delivery.`,
    followNote: "Changes also rebuild your current plan. Saved plans stay as they are.",
    followFailed: "Saved, but your current plan could not be rebuilt.",
    noDays: "Choose at least one lunch or dinner day.",
    invalid: "Some choices could not be saved. Reload the page and choose again.",
    failed: "Could not save. Please try again.",
  },

  me: {
    account: "Account",
    guest: "Log in to use the same preferences and plans on other devices. You can also sign up with this button.",
    login: "Log in or sign up",
    logOut: "Log out",
    preferences: "Meal preferences",
    weekly: "Weekly suggestions",
    weeklyOn: "On",
    weeklyOff: "Off",
    change: "Change preferences in Plan",
    support: "Contact us",
  },

  chat: {
    title: "Plan",
    chooseConditions: "Set conditions",
    log: "Conversation",
    you: "You",
    nothing: "No meals can be ordered with these conditions",
    fromDefaults: "Built from the standard settings",
    fromPreferences: "Built from your preferences",
    empty: "Open the search panel and choose days and a budget to find meals.",
    editConditions: "Edit conditions",
    openPanel: "Open search panel",
    placeholder: "What would you like?",
    send: "Send",
    privacy: "Please do not write your name or address.",
    searching: "Searching…",
    sending: "Sending…",
    quick: "Quick hints",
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
    budgets: { plan: "Per meal", items: "Per item" },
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
    changeExcluded: "(change)",
    changePreferences: "Change preferences",
    reset: "Reset",
    submit: "Search",
  },

  cards: {
    nextWeek: "Suggestions for next week",
    editMeal: (day, meal, name) => `Change ${date(day)} ${mealNames[meal]}, ${name}`,
    edit: "Change",
    editHint: "Tap a meal to see its details.",
    moveHint: "Drag a picture to eat it on another day.",
    moved: (to, from) => {
      const name = (slot: typeof from) => `${date(slot.date)} ${mealNames[slot.mealTime]}`;
      const price = to.priceDiff === 0 ? "" : ` The total is ${yen(Math.abs(to.priceDiff))} ${to.priceDiff < 0 ? "less" : "more"}.`;
      return `${to.swapped ? `Swapped ${name(from)} and ${name(to)}.` : `Moved ${name(from)} to ${name(to)}.`}${price}`;
    },
    empty: "Nothing planned",
    eatOn: "Day to eat",
    moveTo: (day, meal, dish) => `${date(day)} ${mealNames[meal]}${dish ? `, swap with ${dish}` : ""}`,
    earlier: "Earlier",
    later: "Later",
    fresh: "Freshly made",
    work: (minutes, cooking) => (cooking ? `Needs cooking, ${minutes} min` : `Reheat, ${minutes} min`),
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
      budget: "This goes over your budget per meal.",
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
    itemsLater: "Tap a price to put the item in your meal plan. You cannot order a single item yet.",
    toCart: (name, price) => `Add ${name} (${price}) to cart`,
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
        `up to ${yen(c.budget)} ${c.mode === "plan" ? "per meal" : "per item"}`,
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
    storages,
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

  search: {
    title: "Search",
    text: "Dish or shop",
    level: "How ready it is",
    allLevels: "All",
    allNote: "Choose from prepared ingredients to freshly made meals.",
    date: "Day to eat",
    anyDate: "Any day",
    meal: "Lunch or dinner",
    anyMeal: "Lunch & dinner",
    more: (n) => (n ? `Filters (${n})` : "Filters"),
    any: "Any",
    names: {
      effort: "Effort", minutes: "Work time", price: "Price", method: "How to get it", storage: "Storage", kcal: "Energy",
      protein: "Protein", salt: "Salt",
    },
    methods: { any: "Either", pickup: "Pickup", delivery: "Delivery" },
    upTo: (value) => `Up to ${value}`,
    atLeast: (value) => `${value} or more`,
    minutes: (n) => `${n} min`,
    clear: "Clear filters",
    count: (n) => count(n, "item"),
    sort: "Sort by",
    sorts: { ease: "Least effort", price: "Lowest price", protein: "Most protein", kcal: "Least energy", salt: "Least salt" },
    excluded: (names) => `Items with ${names.join(", ")} are not shown.`,
    noneExcluded: "No allergens are excluded.",
    changeExcluded: "Change in Plan",
    empty: "No items match. Try removing a filter.",
    add: (name) => `Add ${name} to cart`,
  },
  item: {
    back: "Back",
    work: ({ level, homeMinutes, needsCooking, storageId }) =>
      level === 4 ? "Freshly made" : `${needsCooking ? "Cook" : "Reheat"} ${homeMinutes} min, ${storages[storageId]}`,
    receiving: ({ method, pickupDate, mealTime, pickupStart }) =>
      method === "pickup" ? `Pick up for ${mealNames[mealTime]} on ${date(pickupDate)}` : `Delivered from ${dateTime(pickupStart)}`,
    summary: (level, provider) => `${level}, serves 1. ${provider}`,
    steps: "How to finish",
    needsCooking: "Needs cooking. ",
    cookThrough: "Do not eat it as it is. Cook until the center is done.",
    together: "Sides and staples to go with it",
    nutrition: "Nutrition per serving",
    nutrients: { kcal: "Energy", protein: "Protein", fat: "Fat", carbs: "Carbs", salt: "Salt" },
    basis: { measured: "Measured values registered by the shop.", estimated: "Estimated values registered by the shop." },
    names: {
      allergens: "Allergens", ingredients: "Ingredients", effort: "Work at home", storage: "Storage",
      deadline: "Order by", receive: "How to get it", shipping: "Delivery fee", seller: "Seller", place: "Shop address",
    },
    noAllergens: "None registered",
    effort: ({ level, homeMinutes, needsCooking }) =>
      level === 4 ? "None. Ready to eat" : `${needsCooking ? "Needs cooking" : "Reheat"}, ${homeMinutes} min`,
    storages: { ambient: "Room temperature", chilled: "Refrigerated", frozen: "Frozen" },
    dateTypes: { use_by: "Use by", best_before: "Best before" },
    lasts: (n, until) => (n > 0 ? `At least ${count(n, "day")} after arrival (${until})` : until),
    until: (at) => at,
    pickupWindow: (from, to) => `Pick up from ${from} to ${to}`,
    deliveryWindow: (from, to) => `Delivered from ${from} to ${to}`,
    fee: (yen) => `${yen} per delivery`,
    cancelTitle: "Orders cannot be canceled or refunded",
    cancelNote: "Please check the item, date and time before you order.",
    excluded: "This contains an allergen you exclude, so it cannot go in your plan.",
    closed: "Orders for this item have closed.",
    soldOut: "This item is sold out.",
    add: "Add to cart",
    close: "Close",
    chooseOwn: "Choose the meal yourself",
    chooseMeal: "Which meal should it go in?",
    chooseNote: "You will see the change in price and effort before you decide.",
    now: (names) => `Now: ${names.join(", ")}`,
    weekOf: (weekStart) => `Plan from ${date(weekStart)}`,
    saved: "Saved",
    noPlan:
      "No meal in your current plans can take this item. The day, effort limit or delivery method does not match, or the meals have no main dish.",
    noPreferences: "First, build a week of meals in Plan.",
    openChat: "Open Plan",
  },

  orders: {
    title: "Orders",
    views: { ordered: "Ordered", saved: "Saved", calendar: "Calendar" },
    view: "View",
    byEating: "View by day to eat",
    byReceiving: "View by delivery or pickup",
    noOrders: "You have no orders.",
    orderLater: "Ordering and payment are not available yet.",
    span: (from, to) => `${monthDay(from)} – ${monthDay(to)}`,
    window: (from, to) => `${jstTime(from)}–${jstTime(to)} on ${date(jstDate(from))}`,
    from: (provider, method) => (method === "delivery" ? `Delivery from ${provider}` : `Pick up at ${provider}`),
    eatAt: (day, meal) => `For ${mealNames[meal]} on ${date(day)}`,
    keep: { ambient: "Keep at room temperature", chilled: "Keep in the fridge", frozen: "Keep in the freezer" },
    consumeBy: (at) => `Use by ${at}`,
    cookingSteps: "Needs cooking. See how to finish",
    dayTotal: (kcal, protein, salt) => `Day total: ${kcal}kcal, protein ${protein}g, salt ${salt}g`,
    weekTotal: (n, price, work) => `${count(n, "meal")}, ${price}. Work at home: ${work}`,
    work: (minutes) => (minutes === 0 ? "none" : `${minutes} min`),
    status: {
      valid: "Ordered", shipped: "Shipped", on_sale: "On resale", received: "Received", sold: "Resold",
      expired: "Expired", refunded: "Refunded", saved: "Saved",
    },
    shortStatus: {
      valid: "Order", shipped: "Sent", on_sale: "Resale", received: "Done", sold: "Sold", expired: "Lost",
      refunded: "Refund", saved: "Saved",
    },
    savedNote: "You have not ordered these yet. Prices and stock are not reserved.",
    plans: "Meal plans",
    items: "Items",
    noPlans: "No saved plans. You can save one in the Plan tab.",
    noItems: "No saved items. You can save one from its details page.",
    planTitle: (from, to, n) => `${from === to ? date(from) : `${date(from)} – ${date(to)}`}, ${count(n, "meal")}`,
    planNote: (work, until) => `Work at home: ${work}. Order by ${until}.`,
    closedMeals: (n) => `${count(n, "meal")} cannot be ordered now. Change or remove ${n === 1 ? "it" : "them"}.`,
    closedPlan: "This plan cannot be ordered now.",
    closedItem: "Cannot be ordered now. It is closed, sold out, or contains an allergen you exclude.",
    remove: "Remove",
    removeNamed: (name) => `Remove ${name} from saved`,
    seePlan: "See the plan",
    addToPlan: "Add to plan",
    saveFailed: "Could not change what is saved. Please try again.",
    month: (year, month) => `${MONTHS[month - 1]} ${year}`,
    previous: "Previous month",
    next: "Next month",
    nothing: "Nothing on this day.",
    none: "nothing",
    until: (at) => `Not ordered yet. Order by ${at}.`,
    closed: "Not ordered yet. Orders have closed.",
  },

  checkout: {
    title: "Review your order",
    back: "Back to the plan",
    count: (n) => count(n, "meal"),
    seller: (name) => `Seller: ${name}`,
    receive: (method, span) => (method === "delivery" ? `Delivery ${span}` : `Pick up ${span}`),
    allergens: (names) => (names ? `Allergens: ${names}` : "No allergens registered"),
    problems: {
      excluded: "Cannot be ordered. It contains an allergen you exclude.",
      day: "Cannot be ordered. It cannot be eaten on this day.",
      closed: "Cannot be ordered. The deadline has passed.",
      soldOut: "Cannot be ordered. There is not enough stock.",
      area: "Cannot be ordered. It is not available in your area.",
    },
    blocked: "Some items cannot be ordered. Please change or remove those meals.",
    wrongDay: (slot, dish) => {
      const at = ({ date: day, mealTime }: typeof slot) => `${mealNames[mealTime]} on ${date(day)}`;
      return dish.level === 4
        ? `Cannot be ordered. It is not available for ${at(slot)}. This one is for ${at({ date: dish.pickupDate, mealTime: dish.mealTime })}.`
        : `Cannot be ordered. For ${at(slot)}, it arrives too late or is past its date.`;
    },
    replacements: "Meals you can have instead",
    noReplacement: "There is no other meal to choose.",
    replace: "Take this",
    replaceWith: (name) => `Take ${name} instead`,
    fix: "Go back and change the plan",
    gone: (n) => `${count(n, "meal")} will leave the plan because the shop stopped offering ${n === 1 ? "it" : "them"}.`,
    changed: (before, after) => `Something changed after this plan was made. The total goes from ${before} to ${after}.`,
    reprice: "Review with the current details",
    duplicate: (day, meal) => `You already ordered a meal for ${mealNames[meal]} on ${date(day)}.`,
    subtotal: "Items",
    total: "Amount to pay",
    orderBy: (at) => `Order by ${at}. Prices and stock are not reserved yet.`,
    payWhen: "You pay by card when you press “Agree and pay”.",
    noCancel: "Orders cannot be canceled or refunded after payment.",
    resale: (days) =>
      `You can put a meal up for resale before you pick it up, or before the shop starts preparing the delivery. If it sells, you get the amount minus a fee as credit, valid for ${days} days. Meals not picked up at the shop go up for resale automatically, and expire if they do not sell.`,
    pay: (total) => `Agree and pay ${total}`,
    payLater: "Payment is not available yet. Nothing has been ordered.",
    stale: "This plan was updated or skipped. Please check the current one in the Plan tab.",
    noPreferences: "Please choose your preferences in Plan first, so we can check the allergens you exclude.",
    failed: "Could not review again. Please try again.",
  },
  address: {
    title: "Delivery address",
    enter: "Add delivery address",
    change: "Change",
    missing: "Some items are delivered. Please add an address.",
    fields: {
      name: "Name", postalCode: "Postal code", address: "Prefecture, city and street address",
      building: "Building and room (if any)", phone: "Phone number",
    },
    errors: {
      name: "Enter a name of up to 50 characters.",
      postalCode: "Enter the postal code as 7 digits.",
      address: "Enter an address of up to 200 characters.",
      building: "Enter up to 100 characters.",
      phone: "Enter a phone number of 10 or 11 digits starting with 0.",
    },
    use: "Used only to deliver your meals.",
    save: "Save",
    saveAndReview: "Save and go back to the order",
    failed: "Could not save. Please try again.",
    lines: ({ name, postalCode, address, building, phone }) =>
      [name, `〒${postalCode.slice(0, 3)}-${postalCode.slice(3)} ${address}`, building, phone].filter(Boolean),
  },

  talk: {
    request: (c, efforts) =>
      `Find ${c.mode === "plan" ? "a meal plan" : "single items"}: ` +
      [
        conditionDays(c),
        `up to ${yen(c.budget)} ${c.mode === "plan" ? "per meal" : "per item"}`,
        ...conditionDetails(c, efforts),
        ...(c.kind === "any" ? [] : [kindWord(c.kind)]),
        goalPhrases[c.goal],
      ].join(", "),
    plan: (weekStart, meals: MealTime[], n, budget) =>
      `Here ${n === 1 ? "is" : "are"} ${count(n, "meal")} (${meals.join(" and ")}) for the week of ${monthDay(weekStart)}, each up to ${yen(budget)}.`,
    weeks: { busy: "Busy week", save: "Save money", light: "Eat lighter" },
    cart: (name) => `Add ${name} to cart`,
    placed: (name, day, meal) => `Added ${name} to ${date(day)} ${mealNames[meal]}.`,
    updated: ({ count: n, ...change }) =>
      n === 0 && change.priceDiff === 0 ? "The suggestion stays the same." : `Changed ${count(n, "meal")}. ${difference(change)}`,
    leftOut: (names) => `No longer fits and was left out: ${names.join(", ")}.`,
    notPlaced: (name) => `Could not add ${name} to the suggestion.`,
    cartProblems: {
      excluded: "It contains an allergen you exclude.",
      unavailable: "Orders have closed or it is sold out.",
      conditions: "It does not match your effort limit or how you receive food.",
      week: "It cannot be eaten on the days you chose that week.",
      main: "No day has a main dish to go with it.",
      already: "It is already in the suggestion.",
    },
    items: (weekStart, n) =>
      `${count(n, "item")} ${n === 1 ? "fits" : "fit"} your conditions in the week of ${monthDay(weekStart)}.`,
    noResult: "No meals fit your conditions.",
    excluded: (names) => `Excluded allergens: ${names.join(", ")}.`,
    shortage: ({ missing, overBudget, raise, noOffer, noVariety, maxProviders }) => [
      `${count(missing, "meal")} could not be filled.`,
      ...(overBudget === 0 ? []
        : raise ? [`Raising the budget to ${yen(raise.budget)} per meal adds ${count(raise.count, "meal")}.`]
        : [`For ${overBudget}, nothing fits the budget per meal.`]),
      ...(noOffer > 0 ? [`For ${noOffer}, no meal is available on that day.`] : []),
      ...(noVariety > 0
        ? [`For ${noVariety}, there are not enough different dishes (each dish once a week, up to ${maxProviders} shops a week).`]
        : []),
    ],
    loosening: (hint, efforts, unit) => {
      const gain = count(hint.count, unit);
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
