// Checks the delivery address form.

export type Address = { name: string; postalCode: string; address: string; building: string; phone: string };
export type AddressField = keyof Address;
export const ADDRESS_FIELDS = ["name", "postalCode", "address", "building", "phone"] as const satisfies AddressField[];
export const ADDRESS_MAX: Record<AddressField, number> = { name: 50, postalCode: 10, address: 200, building: 100, phone: 20 };

/** Returns the address in the form to store, or the fields that need fixing */
export function parseAddress(input: Record<AddressField, unknown>): { address: Address } | { wrong: AddressField[] } {
  const text = (field: AddressField) => {
    const value = input[field];
    // Line breaks and other invisible characters would break the shipping label, so turn them into spaces
    return typeof value === "string" ? value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim() : "";
  };
  // Accept numbers in full width or with hyphens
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
