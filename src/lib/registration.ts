// 会員登録を求める時点の決まりごと。どの戦略を使うかは、設定の Mode で選ぶ。

/** open はアプリを使い始めるとき、save は献立や商品を保存するとき、order は注文するとき */
export type Moment = "open" | "save" | "order";

const STRATEGIES: Record<string, readonly Moment[]> = {
  "first-order": ["order"],
  "on-save": ["save", "order"],
  "on-open": ["open", "save", "order"],
};

export function needsRegistration(strategy: string, moment: Moment): boolean {
  // 注文には、どの Mode でも登録が要る
  if (moment === "order") return true;
  const moments = STRATEGIES[strategy];
  if (!moments) throw new Error(`会員登録の戦略がありません: ${strategy}`);
  return moments.includes(moment);
}
