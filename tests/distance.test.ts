import { expect, it } from "vitest";
import { metersBetween } from "@/lib/distance";

it("measures the distance between two places", () => {
  const tokyo = { latitude: 35.6812, longitude: 139.7671 };
  const osaka = { latitude: 34.7025, longitude: 135.4959 };
  expect(metersBetween(tokyo, tokyo)).toBe(0);
  expect(metersBetween(tokyo, osaka) / 1000).toBeCloseTo(403, -1);
  expect(metersBetween(osaka, tokyo)).toBeCloseTo(metersBetween(tokyo, osaka));
});
