import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { DateString, MealTime, PanelConditions, Weekday } from "../types";
import type { Messages } from "./ja";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const kinds = {
  any: "Any", meat: "Meat", fish: "Fish", vegetable: "Veggie", japanese: "Japanese", western: "Western",
};
const storages = { ambient: "room temperature", chilled: "refrigerated", frozen: "frozen" };
const goals = { balance: "Balanced", protein: "Protein", salt: "Low salt", kcal: "Low cal" };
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
    notAnswered: "Not chosen yet",
    daysFor: (meal) => (meal === "lunch" ? "Lunch days" : "Dinner days"),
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
    allergens: "Allergens",
    leaveOut: "Cannot eat",
    none: "None",
    notSet: "Not set",
    done: "Done",
    answerFirst: "Choose before the review. If there is nothing, press “None”.",
    support: "Contact us",
  },

  chat: {
    title: "Plan",
    nothing: "No meals can be ordered with these conditions",
    networkError: "Could not connect. Please try again.",
    changeFailed: "Could not make the change. Please try again.",
  },

  plan: {
    suggestion: "Suggested order",
    learned: "What we know",
    settings: "Settings",
    count: (n) => count(n, "meal"),
    details: (name) => `Details: ${name}`,
    like: (name) => `Like: ${name}`,
    avoid: (name) => `Not this: ${name}`,
    likes: (name) => `Likes ${name}`,
    avoids: (name) => `No ${name}`,
    unmark: (label) => `${label}. Press to undo`,
    correct: (label) => `${label}. Press to change`,
    light: "Light",
    rich: "Rich",
    upTo: (amount) => `Up to ${yen(amount)} a meal`,
    one: "Meal",
    limit: "max",
    leaveOut: "Cannot eat",
    nothing: "None",
    others: "More",
    withoutNames: (names) => `Without ${names.join(", ")}`,
    withoutNone: "Nothing left out",
    leftOut: (names) =>
      names === null ? "You have not chosen what you cannot eat yet."
      : names.length > 0 ? `Dishes with ${names.join(", ")} are left out, based on what shops registered.` : "No dishes are left out for allergens.",
    notFitting: (names) => `Not included because it does not fit: ${names.join(", ")}.`,
    effortRaised: "The types you chose need more work than your effort limit, so those are included too.",
    raise: (amount) => `Allow up to ${yen(amount)} a meal`,
    types: "Type of food",
    fat: "Taste",
    budget: "Budget per meal",
    dishes: "Dishes you like",
    skip: "Next",
    decide: "Review and order",
    changed: (n, total) => `Changed ${count(n, "meal")}. The total is ${yen(total)}.`,
    resized: (n, total) => `Now ${count(n, "meal")}. The total is ${yen(total)}.`,
    unchanged: "The current meals fit.",
    toCurrent: "See the current suggestion",
    save: "Save",
  },

  cards: {
    suggested: "Suggested order",
    withShipping: (fee) => (fee === 0 ? "No delivery fee." : `Includes ${yen(fee)} delivery.`),
    editMeal: (name) => `Change ${name}`,
    changeDay: (name) => `Change the day for ${name}`,
    empty: "Nothing planned",
    eatOn: "Day to eat",
    fresh: "Freshly made",
    work: (minutes, cooking) => (cooking ? `Needs cooking, ${minutes} min` : `Reheat, ${minutes} min`),
    noStaple: "No rice or bread included",
    cookThrough: "Cook the main dish through to the center.",
    shipping: "Delivery fee",
    tune: "Adjust",
    tunings: { price: "Cheaper", quality: "Better", ease: "Less work" },
    save: "Save",
    saved: "Saved. Press to remove",
    notice: (notice, name) => {
      if (!("found" in notice)) return notice.action === "save" ? "Saved. Prices and stock are not reserved." : "Removed from saved.";
      if (!notice.found) return "Nothing further fits your budget and effort limit.";
      return notice.action === "remove"
        ? `Removed ${notice.dish ?? "one meal"}. ${difference(notice)}`
        : `Changed to ${name}. ${difference(notice)}`;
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
    planSummary: (n, total) => `${count(n, "meal")}, ${yen(total)}`,
    orderUntil: (at) => `Reserve by ${at} (Japan time).`,
    orderClosed: "Reservations are closed.",
    confirm: "Review order",
    dismissed: "Skipped",
    superseded: "Replaced by a newer suggestion",
  },

  meal: {
    change: "Change the meal",
    title: (day, meal) => `${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} ${mealNames[meal]}`,
    level: "Type of meal",
    main: "Main dish",
    complete: "Meal",
    additions: "Side and staple",
    optionWork: (minutes, cooking, storage) => `${cooking ? "Cook" : "Reheat"} ${minutes} min, ${storage}`,
    storages,
    limited: "Types you cannot choose are over your effort limit or not available.",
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
    excluded: (names) => names ? `Left out: ${names.join(", ") || "none"}` : "Allergens: not set",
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
    views: { decide: "Choose days", ordered: "Ordered", calendar: "Calendar" },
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
      expired: "Expired", refunded: "Refunded", saved: "Not ordered yet",
    },
    shortStatus: {
      valid: "Order", shipped: "Sent", on_sale: "Resale", received: "Done", sold: "Sold", expired: "Lost",
      refunded: "Refund", saved: "Plan",
    },
    waiting: (n) => `${count(n, "item")} without a day`,
    placeAll: "Choose for me",
    chooseDay: (name) => `Choose a day for ${name}`,
    dayWith: (day, meal, names) => `${date(day)} ${mealNames[meal]}${names ? `, now ${names}` : ""}`,
    noDay: "No day",
    noDayNamed: (name) => `Take the day from ${name}`,
    takeOut: (name) => `Remove ${name} from the order`,
    cannotOrder: "Unavailable",
    previousWeek: "Move to the week before",
    nextWeek: "Move to the week after",
    placed: (n, total) => `${count(n, "item")} ${yen(total)}`,
    shipping: (fee) => (fee === 0 ? "No delivery fee" : `Delivery ${yen(fee)}`),
    allergens: (names) =>
      names === null ? "Allergens: not set" : names.length === 0 ? "Allergens left out: none" : `Left out: ${names.join(", ")}`,
    notIncluded: (n) => `${count(n, "item")} without a day will not be ordered.`,
    noDayFor: (n) => `No day this week fits ${count(n, "item")}. Choose a day or change the week.`,
    failures: {
      stale: "Something had changed. Please try again.",
      unavailable: "Some dishes cannot be ordered now.",
    },
    changeFailed: "Could not change it. Please try again.",
    nothingPicked: "Dishes you pick appear here.",
    toSearch: "Pick in Search",
    toPlan: "See what Plan suggests",
    plans: "Saved meal plans",
    usePlan: "Use this plan",
    planTitle: (from, to, n) => `${from === to ? date(from) : `${date(from)} – ${date(to)}`}, ${count(n, "meal")}`,
    closedItem: "Cannot be ordered now. It is closed, sold out, or contains an allergen you exclude.",
    remove: "Remove",
    removeNamed: (name) => `Remove ${name} from saved`,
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
    back: "Back",
    toOrders: "Open Orders",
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
    fix: "Go back and change it",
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
    stale: "This plan was updated or skipped. Please check the current one in Orders.",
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
    notPlaced: (name) => `Could not add ${name} to the suggestion.`,
    cartProblems: {
      excluded: "It contains an allergen you exclude.",
      unavailable: "Orders have closed or it is sold out.",
      conditions: "It does not match your effort limit or how you receive food.",
      week: "It cannot be eaten on the days you chose that week.",
      main: "No day has a main dish to go with it.",
      already: "It is already in the suggestion.",
    },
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
  },
};
