import { expect, it } from "vitest";
import { preferredLocale } from "@/lib/i18n/locales";

it.each([
  ["ja,en-US;q=0.9,en;q=0.8", "ja"],
  ["en-GB,en;q=0.9,ja;q=0.8", "en"],
  ["fr;q=1, ja;q=0.3, en;q=0.7", "en"],
  ["en;q=0, ja;q=0.1", "ja"],
  ["fr-FR,fr;q=0.9", "ja"],
  [null, "ja"],
])("turns the browser setting %s into %s", (header, locale) => {
  expect(preferredLocale(header)).toBe(locale);
});
