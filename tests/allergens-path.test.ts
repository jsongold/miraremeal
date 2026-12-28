import { describe, expect, it } from "vitest";
import { allergensPath, readNext } from "@/app/me/allergens/path";

describe("where the allergen picker goes on to", () => {
  it("reads back the address it was given", () => {
    const next = "/checkout/1?from=a&b=c";
    expect(readNext(new URL(allergensPath(next), "http://x").searchParams.get("next"))).toBe(next);
    expect(allergensPath()).toBe("/me/allergens");
  });

  it("never leaves the app", () => {
    for (const next of ["//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "javascript:alert(1)", "", undefined, ["/me"]]) {
      expect(readNext(next)).toBeNull();
    }
  });
});
