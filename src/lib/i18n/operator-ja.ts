/** Text of the operator screen. It is only in Japanese */
export const operatorText = {
  title: "運営の管理", logOut: "ログアウト", reason: "理由（記録に残ります）", done: "記録しました。", wrong: "入力を確かめてください。", gone: "状態が変わっています。読み直してください。",
  inquiries: { title: "問い合わせ", none: "問い合わせはありません。", reply: "返事", send: "返事を送る", replied: (text: string) => `返事：${text}` },
  stops: {
    title: "緊急停止", note: "新しい注文がすぐに止まります。注文済みの分は残ります。", target: "止めるもの", add: "止める", lift: "再開する", active: "停止中", none: "止めているものはありません。",
    scopes: { area: "エリア", provider: "お店", menu: "料理", agent: "おまかせとチャット" },
  },
  order: {
    title: "注文を調べる", number: "注文番号", find: "探す", none: "この注文番号は見つかりません。", ask: "全額の返金を申請する",
    received: (method: string, at: string) => `代金：${method}で受け取り済み（${at}）`, notReceived: "代金：アプリの外での受け取りは、まだ記録がありません。",
    methods: { cash: "現金", transfer: "銀行振込" }, record: (method: string) => `${method}で受け取った`,
  },
  money: {
    title: "返金と送金の承認", note: "申請した人とは別の人が承認すると、記録されます。", none: "承認を待つものはありません。",
    kinds: { refund: "返金", shop: "お店への調整" }, own: "自分の申請は承認できません。", approve: "承認する", reject: "取り消す",
    shop: "お店", amount: "金額（円。減らすときはマイナス）", askShop: "調整を申請する",
  },
  payouts: { title: "お店への送金", mock: "練習用の記録です。実際のお金は動きません。", send: (name: string) => `${name}への送金を記録する`, nothing: "送る額がありません。" },
};
