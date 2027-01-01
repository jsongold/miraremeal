import { jstDate, jstTime, monthAndDay, summarizeDays, weekdayOf } from "../dates";
import type { DateString, Weekday } from "../types";
import type { Messages } from "./ja";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const kinds = {
  meat: "Meat", fish: "Fish", vegetable: "Veggie", japanese: "Japanese", western: "Western",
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

export const en: Messages = {
  sentenceGap: " ",
  list: (items) => items.join(", "),
  yen,
  date,
  dateTime,
  monthDay,
  days,
  weekdays: WEEKDAYS,
  weekdayNames: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  weekdayButtons: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
  kinds,
  goals,

  app: {
    notFound: "Page not found",
    notFoundLead: "The link is old, or the item is no longer offered.",
    toHome: "Back to the top",
    broken: "This page could not be shown",
    brokenLead: "Please wait a moment and try again.",
    retry: "Try again",
    description: "Reserve a week of meals from shops near you.", language: "Language",
  },
  nav: { label: "Main", home: "Back to the top", chat: "Inbox", search: "Search", orders: "Orders", me: "My page" },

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
      priorities: "Matters most", goal: "Nutrition goal", area: "Pickup area",
    },
    priorityNames: { price: "Price", quality: "Quality", ease: "Less effort" },
    moreAllergens: (n) => `${n} more allergens`,
    pickerTitles: { days: "Days you eat, every week" },
    done: "Done",
    noAllergens: "Nothing to exclude",
    notAnswered: "Not chosen yet",
    noPriorities: "Nothing in particular",
    upTo: (amount) => `Up to ${yen(amount)}`,
    atMost: (meals, total) => `At most ${yen(total)} for ${count(meals, "meal")}, plus delivery.`,
    followNote: "Changing these also changes the set in your inbox. The dishes in Orders stay.",
    noDays: "Choose at least one day.",
    invalid: "Some choices could not be saved. Reload the page and choose again.",
    failed: "Could not save. Please try again.",
  },

  me: {
    account: "Account",
    guest: "Log in to use the same preferences and plans on other devices. You can also sign up with this button.",
    login: "Log in or sign up",
    logOut: "Log out",
    preferences: "Meal preferences",
    leaveOut: "Cannot eat",
    none: "None",
    done: "Done",
    answerFirst: "Choose before the review. If there is nothing, press “None”.",
    support: "Contact us",
  },

  /** Messages from the app, and the answers to them */
  inbox: {
    react: "React",
    reactions: { good: "Good", love: "Love it", yum: "Looks tasty", hmm: "Not sure", bad: "Not for me" },
    unread: (n) => `${n} new`,
  },

  chat: {
    title: "Inbox",
    nothing: "No meals can be ordered with these conditions",
    networkError: "Could not connect. Please try again.",
    changeFailed: "Could not make the change. Please try again.",
  },

  plan: {
    suggestion: "Picked for you",
    another: "Another suggestion",
    toSettings: "Change preferences in My page",
    onlyWay: (way) => `${way} only. You can change this in Search.`,
    count: (n) => count(n, "meal"),
    rest: (n) => `${n} more`,
    details: (name) => `Details: ${name}`,
    noOther: "There is no other set within these conditions.",
    order: (n) => `Put ${count(n, "meal")} in Orders`,
    setChanged: "The dishes have changed. Please check them again.",
    complete: "Orders has all the meals for the week.",
    toOrders: "See Orders",
    intro: (n, amount, only) => `I picked ${count(n, "meal")} for up to ${yen(amount)} each${only && ` from ${only}`}.`,
    fromAll: "Pick without the filters",
    shipping: (fee) => (fee === 0 ? "No delivery fee." : `Delivery is ${yen(fee)} extra.`),
    deadline: (at) => `Order the dishes in Orders by ${at}.`,
    leftOut: (names) =>
      names === null ? "Allergens: not set" : names.length > 0 ? `Left out: ${names.join(", ")}` : "Allergens: nothing left out",
    missing: (n) => `Nothing else fits for the other ${count(n, "meal")}.`,
    toCurrent: "See the current suggestion",
  },

  cards: {
    suggested: "Suggested order",
    withShipping: (fee) => (fee === 0 ? "No delivery fee." : `Includes ${yen(fee)} delivery.`),
    editMeal: (name) => `Change ${name}`,
    empty: "Nothing planned",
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

  find: {
    open: "Find a dish",
    placeholder: "Dish or shop",
    recent: "Recent searches",
    forget: "Clear",
    clearAll: "Clear all",
    liked: "Dishes you like",
    recommended: "Recommended",
    more: "More conditions",
    chosen: (names) => (names.length > 2 ? `${names[0]} +${names.length - 1}` : names.join(", ")),
  },

  search: {
    title: "Search",
    results: "Items",
    foods: "Kind of food",
    fields: { level: "How ready it is", price: "Limit per meal" },
    any: "Any",
    names: {
      effort: "Effort", minutes: "Work time", storage: "Storage", kcal: "Energy",
      protein: "Protein", salt: "Salt",
    },
    receive: "How to get it",
    methods: { pickup: "Pickup", delivery: "Delivery" },
    upTo: (value) => `Up to ${value}`,
    atLeast: (value) => `${value} or more`,
    minutes: (n) => `${n} min`,
    count: (n) => count(n, "item"),
    sort: "Sort by",
    sorts: { ease: "Least effort", price: "Lowest price", protein: "Most protein", kcal: "Least energy", salt: "Least salt" },
    excluded: (names) => names ? `Left out: ${names.join(", ") || "none"}` : "Allergens: not set",
    empty: "There is nothing to order right now.",
    noMatch: "No items match.",
    clear: "Remove the filters",
    like: (name) => `Like ${name}`,
    toOrders: "See Orders",
    start: "Plan your week\nof meals",
    toChat: "See suggestions",
    week: (done, days) => (done < days ? `${done} of ${days} days\ndecided` : "Your week\nis ready"),
    both: "All",
    nearby: {
      title: "Near you",
      use: "Use my location",
      states: {
        ask: "Nearest shops first. Your location stays on this device.",
        locating: "Finding your location…",
        denied: "Location is not allowed. Allow it in your browser settings, then tap again.",
        failed: "Your location could not be found. Please try again.",
      },
      none: "There are no shops to pick up from near you.",
      distance: (meters) => (meters < 995 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toFixed(1)} km`),
    },
    seeAll: (name) => `See all: ${name}`,
    showResults: (n) => `Show ${count(n, "item")}`,
  },
  item: {
    back: "Back",
    work: ({ level, homeMinutes, needsCooking, storageId }) =>
      level === 4 ? "Freshly made" : `${needsCooking ? "Cook" : "Reheat"} ${homeMinutes} min, ${storages[storageId]}`,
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
    noAllergens: "No information",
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
    unregistered: "The shop gave no allergen information, so it cannot go in your plan while you exclude allergens.",
    closed: "Orders for this item have closed.",
    soldOut: "This item is sold out.",
    like: "Like",
    close: "Close",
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
    eatAt: (day) => `For ${date(day)}`,
    keep: { ambient: "Keep at room temperature", chilled: "Keep in the fridge", frozen: "Keep in the freezer" },
    consumeBy: (at) => `Use by ${at}`,
    cookingSteps: "Needs cooking. See how to finish",
    dayTotal: (kcal, protein, salt) => `Day total: ${kcal}kcal, protein ${protein}g, salt ${salt}g`,
    weekTotal: (n, price, work) => `${count(n, "item")}, ${price}. Work at home: ${work}`,
    work: (minutes) => (minutes === 0 ? "none" : `${minutes} min`),
    status: {
      valid: "Ordered", shipped: "Shipped", on_sale: "On resale", received: "Received", sold: "Resold",
      expired: "Expired", refunded: "Refunded", saved: "Not ordered yet",
    },
    shortStatus: {
      valid: "Order", shipped: "Sent", on_sale: "Resale", received: "Done", sold: "Sold", expired: "Lost",
      refunded: "Refund", saved: "Plan",
    },
    editor: "Edit the week",
    dayToEdit: "Day to edit",
    fold: "Close the editor",
    unfold: "Open the editor",
    move: "Move",
    moveWhere: "Choose the day to move it to.",
    tapToAdd: "Tap a dish to add it to this day.",
    likes: "Liked dishes",
    dish: (name, price, times) => `${name} ${yen(price)}${times > 0 ? `, ${times} on this day` : ""}`,
    noLikes: "Dishes you like appear here.",
    only: { pickup: "Pickup only", delivery: "Delivery only" },
    onlyWhy: { pickup: "You pick this up at the shop, but you chose delivery only.", delivery: "This is delivered, but you chose pickup only." },
    include: { pickup: "Include pickup", delivery: "Include delivery" },
    excludedWhy: (names) => `It contains an allergen you leave out (${names}), so you cannot choose it.`,
    unregistered: { short: "No allergen info", why: "The shop gave no allergen information, so you cannot choose it while you exclude allergens." },
    misfits: (n) => `Change or remove ${count(n, "item")} that ${n === 1 ? "does" : "do"} not fit.`,
    undo: "Undo",
    auto: "Auto",
    placeAll: "Auto-place liked dishes",
    andMore: (count) => `+${count} more`,
    dayWith: (day, names) => `${date(day)}${names ? `, now ${names}` : ""}`,
    takeOut: (name) => `Remove ${name} from the order`,
    takeOne: (name) => `Take off one ${name}`,
    cannotOrder: "Unavailable",
    previousWeek: "Move to the week before",
    nextWeek: "Move to the week after",
    placed: (n) => count(n, "item"),
    total: (total) => `Total ${yen(total)}`,
    shipping: (fee) => (fee === 0 ? "No delivery fee" : `Delivery ${yen(fee)}`),
    allergens: (names) =>
      names === null ? "Allergens: not set" : names.length === 0 ? "Allergens left out: none" : `Left out: ${names.join(", ")}`,
    failures: {
      stale: "Something had changed. Please try again.",
      unavailable: "Some dishes cannot be ordered now.",
      noDay: "No liked dish fits the empty days.",
    },
    changeFailed: "Could not change it. Please try again.",
    toSearch: "Go to Search",
    toPlan: "See suggestions",
    plans: "Saved meal plans",
    usePlan: "Use this plan",
    planTitle: (from, to, n) => `${from === to ? date(from) : `${date(from)} – ${date(to)}`}, ${count(n, "item")}`,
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
    count: (n) => count(n, "item"),
    seller: (name) => `Seller: ${name}`,
    receive: (method, span) => (method === "delivery" ? `Delivery ${span}` : `Pick up ${span}`),
    allergens: (names) => (names ? `Allergens: ${names}` : "Allergens: no information"),
    problems: {
      excluded: "Cannot be ordered. It contains an allergen you exclude.",
      unregistered: "Cannot be ordered. The shop gave no allergen information.",
      receive: "Cannot be ordered. You cannot get it the way you chose.",
      day: "Cannot be ordered. It cannot be eaten on this day.",
      closed: "Cannot be ordered. The deadline has passed.",
      soldOut: "Cannot be ordered. There is not enough stock.",
      area: "Cannot be ordered. It is not available in your area.",
    },
    blocked: "Some items cannot be ordered. Please change or remove those meals.",
    wrongDay: (day, dish) =>
      dish.level === 4
        ? `Cannot be ordered. It is not available for ${date(day)}. This one is for ${date(dish.pickupDate)}.`
        : `Cannot be ordered. For ${date(day)}, it arrives too late.`,
    replacements: "Meals you can have instead",
    noReplacement: "There is no other meal to choose.",
    replace: "Take this",
    replaceWith: (name) => `Take ${name} instead`,
    fix: "Go back and change it",
    gone: (n) => `${count(n, "item")} will be left out because the shop stopped offering ${n === 1 ? "it" : "them"}.`,
    changed: (before, after) => `Something changed after this plan was made. The total goes from ${before} to ${after}.`,
    reprice: "Review with the current details",
    duplicate: (day) => `You already ordered a meal for ${date(day)}.`,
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
    noPreferences: "Please choose your preferences in My page first, so we can check the allergens you exclude.",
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
};
