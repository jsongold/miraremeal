// Rules for when to ask for signup. The Mode setting picks the strategy.

/** open is starting to use the app, save is saving a plan or item, order is placing an order */
export type Moment = "open" | "save" | "order";

const STRATEGIES: Record<string, readonly Moment[]> = {
  "first-order": ["order"],
  "on-save": ["save", "order"],
  "on-open": ["open", "save", "order"],
};

export function needsRegistration(strategy: string, moment: Moment): boolean {
  // Ordering needs signup in every Mode
  if (moment === "order") return true;
  const moments = STRATEGIES[strategy];
  if (!moments) throw new Error(`Unknown registration strategy: ${strategy}`);
  return moments.includes(moment);
}
