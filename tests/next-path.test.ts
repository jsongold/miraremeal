import { expect, it } from "vitest";
import { afterLogin, loginPath, pagePath } from "@/lib/next-path";

it("returns to the page someone wanted, and never to another site", () => {
  const page = "/admin/dishes?show=draft&q=a";
  expect(afterLogin({ next: new URL(loginPath(page), "http://x").searchParams.get("next") })).toBe(page);
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "javascript:alert(1)", "", null, ["/a"]]) expect(pagePath(bad)).toBeNull();
  expect(afterLogin({ next: "//evil.test" })).toBe("/me");
  const plan = "40000000-0000-4000-8000-000000000001";
  expect(afterLogin({ plan, next: page })).toBe(`/checkout/${plan}`);
});
