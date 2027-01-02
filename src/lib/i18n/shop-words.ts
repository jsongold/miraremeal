// Japanese words that the chat of a shop understands.

export const STOP = /停止|止め|やめ/;
export const SELL = /再開|販売を?(開始|始め)|売り始め/;
export const ALL = /^(全部|すべて|全て|全品)/;
export const PRICE = /(\d+)円/;
export const RAISE = /(\d+)円(の)?(値上げ|上げ|高く)/;
export const LOWER = /(\d+)円(の)?(値下げ|下げ|安く)/;
export const COUNT = /(\d+)(食|個|品)/;
/** What can stand between the name of a dish and the new value */
export const AFTER_NAME = /(の)?(価格|値段|1日の数|数|販売)?[\sをはも、,:]*$/;
export const BEFORE_COUNT = /(1日|毎日)$/;
/** Ends of a line that change a dish instead of adding one */
export const CHANGE = /[をは].*\d|に(して|変え|変更)?(ください)?$/;
export const INGREDIENTS = /^原材料(は|:|\s)\s*/;

/** Foods that contain an allergen without its name. Only used to suggest from what the shop wrote */
export const CONTAINS: Record<string, string[]> = {
  wheat: ["パン粉", "しょうゆ", "醤油", "うどん", "パスタ"], soy: ["しょうゆ", "醤油", "みそ", "味噌", "豆腐", "油揚げ"],
  egg: ["玉子", "たまご", "マヨネーズ"], milk: ["牛乳", "チーズ", "バター", "生クリーム", "ヨーグルト"],
  shrimp: ["海老", "エビ"], crab: ["カニ", "蟹"], salmon: ["鮭", "サーモン"], mackerel: ["鯖", "サバ"], sesame: ["ゴマ", "胡麻"],
  chicken: ["鶏"], pork: ["豚", "ベーコン", "ハム"], beef: ["牛ひき", "牛バラ"], yam: ["長芋", "山芋"],
};
