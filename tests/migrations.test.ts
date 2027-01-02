import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Whether a migration changes rows. What a function does when it is called later does not count */
const changesData = (sql: string) =>
  /\b(insert\s+into|delete\s+from|merge\s+into|truncate|copy\s+[\w.]+(\s*\([^)]*\))?\s+from)\b|\bupdate\s+(only\s+)?[\w."]+(\s+(as\s+)?\w+)?\s+set\b/i
    .test(sql.replace(/--.*$/gm, "").replace(/\bas\s+(\$\w*\$)[\s\S]*?\1/gi, ""));

it("keeps data out of the migrations", () => {
  const folder = "supabase/migrations/";
  expect(readdirSync(folder).filter((file) => changesData(readFileSync(folder + file, "utf8")))).toEqual([]);
});

it.each([
  ["  insert into t values (1);", true],
  ["create table t (id int); update t set id = 1;", true],
  ["with a as (select 1) update t x set id = 1 from a;", true],
  ["do $$ begin delete from t; end $$;", true],
  ["create trigger a before update or delete on t for each row execute function f();", false],
  ["create table t (id int references u (id) on delete cascade on update set null); -- insert into t", false],
  ["create function f() returns trigger language plpgsql as $$ begin insert into t values (1); return new; end $$;", false],
])("%s", (sql, expected) => expect(changesData(sql)).toBe(expected));
