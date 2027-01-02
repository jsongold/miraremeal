import { read } from "@/api/page";
import { getChoices, getExcludedNames, getMe } from "@/app/load";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { parseQuery, queryString } from "@/lib/search";
import { FindPanel } from "./find-panel";

/** Where to search by words and conditions together. It counts what matches, and Search shows it */
export async function Find({ params }: { params: Record<string, string | string[] | undefined> }) {
  const [{ prefs }, { levels, efforts, budgets, search }, excluded, locale, messages] = await Promise.all([
    getMe(), getChoices(), getExcludedNames(), getLocale(), getMessages(),
  ]);
  const query = parseQuery(params, search, budgets);
  // The panel looks for the words itself, while they are typed
  const conditions = Object.fromEntries(new URLSearchParams(queryString({ ...query, text: "" })));
  const { offers, nearby, likes, recommended } = await read("GET /dishes", { query: { ...conditions, recommend: "1", locale } });
  const dishes = offers.map(({ id, menuId, name, image, price, providerName }) =>
    ({ id, menuId, name, image, price, providerName, liked: likes.includes(menuId) }));
  return (
    <FindPanel dishes={dishes} nearby={nearby.map(({ offer: { id, name, image }, shop }) => ({ id, name, image, shop }))}
      query={query} receive={prefs.receive} settings={search} prices={budgets}
      levels={levels.map(({ id, name }) => ({ id, name }))} efforts={efforts} allergens={messages.search.excluded(excluded)}
      recommended={recommended.flatMap((menuId) => dishes.find((dish) => dish.menuId === menuId) ?? [])} />
  );
}
