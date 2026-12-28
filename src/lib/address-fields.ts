// 届け先の入力を確かめる。

export type Address = { name: string; postalCode: string; address: string; building: string; phone: string };
export type AddressField = keyof Address;
export const ADDRESS_FIELDS = ["name", "postalCode", "address", "building", "phone"] as const satisfies AddressField[];
export const ADDRESS_MAX: Record<AddressField, number> = { name: 50, postalCode: 10, address: 200, building: 100, phone: 20 };

/** 正しければ、保存する形にそろえた届け先を、そうでなければ、直してほしい欄を返す */
export function parseAddress(input: Record<AddressField, unknown>): { address: Address } | { wrong: AddressField[] } {
  const text = (field: AddressField) => {
    const value = input[field];
    // 改行などの見えない文字は、送り状を崩すので空白にする
    return typeof value === "string" ? value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim() : "";
  };
  // 番号は、全角でもハイフン付きでも受け取る
  const digits = (field: AddressField) => text(field).normalize("NFKC").replace(/[\s\-‐‑–—―−ー]/g, "");
  const address: Address = {
    name: text("name"), postalCode: digits("postalCode"), address: text("address"), building: text("building"),
    phone: digits("phone"),
  };
  const wrong = ADDRESS_FIELDS.filter((field) =>
    field === "postalCode" ? !/^\d{7}$/.test(address.postalCode)
    : field === "phone" ? !/^0\d{9,10}$/.test(address.phone)
    : address[field].length > ADDRESS_MAX[field] || (field !== "building" && address[field] === ""));
  return wrong.length > 0 ? { wrong } : { address };
}
