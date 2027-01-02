import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps data out of the migrations", () => {
  const folder = "supabase/migrations/";
  const withData = readdirSync(folder).filter((file) =>
    /^(insert into|update|delete from|truncate|copy|merge into|with)\s/im.test(readFileSync(folder + file, "utf8")));
  expect(withData).toEqual([]);
});
