import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { PlanCard } from "@/components/cards/plan-card";
import { getInOrders, type InOrders, NOTHING_PICKED, planWeek } from "@/lib/chat";
import { mealsIn } from "@/lib/budget";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { listLevels } from "@/lib/offers";
import { EFFORTS } from "@/lib/options";
import { getTaps, NO_TAPS } from "@/lib/preferences";
import { getPlans } from "@/lib/proposals";
import type { Preferences, Taps } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { save } from "./actions";
import styles from "./chat.module.css";
import { ChatScreen, type SetCard } from "./chat-screen";
import { isId } from "./ids";
import { loadPreferenceChoices } from "./load-choices";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

type Choices = Awaited<ReturnType<typeof loadPreferenceChoices>>;
type Levels = Awaited<ReturnType<typeof listLevels>>;

async function loadSet(
  prefs: Preferences, taps: Taps, picked: InOrders, choices: Choices, levels: Levels, now: Date,
): Promise<SetCard> {
  const [locale, m] = await Promise.all([getLocale(), getMessages()]);
  const { meals, shipping, shortage, wanted } = await planWeek(prefs, taps, picked, locale, now);
  const excluded = choices.allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name);
  const needsMore = levels.some(({ id, effort }) =>
    taps.levels.includes(id) && EFFORTS.indexOf(effort) > EFFORTS.indexOf(prefs.maxEffort));
  return {
    items: meals.map(({ price, dishes: [main, ...rest] }) => ({
      offerId: main!.id, menuId: main!.menuId, name: main!.name, image: main!.image, price,
      extras: rest.map(({ id, name }) => ({ id, name })),
    })),
    total: meals.reduce((sum, meal) => sum + meal.price, 0),
    adding: wanted < mealsIn(prefs),
    complete: wanted === 0,
    raise: shortage?.raise?.budget ?? null,
    allergens: m.plan.leftOut(taps.allergensAnswered ? excluded : null),
    notes: [
      ...(shortage ? m.talk.shortage(shortage) : []),
      ...(needsMore && meals.length > 0 ? [m.plan.effortRaised] : []),
      ...(meals.length > 0 ? [m.plan.shipping(shipping)] : []),
    ],
  };
}

export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  // Older addresses of the allergen picker. The order review still sends people to ?ask=<plan>
  const { ask, change } = await searchParams;
  if (ask !== undefined) redirect(allergensPath(isId(ask) ? `/checkout/${ask}` : undefined));
  if (change === "allergens") redirect(allergensPath());

  const [{ userId, prefs, answered }, locale, m, params] = await Promise.all([getViewer(), getLocale(), getMessages(), searchParams]);
  const now = new Date();
  const [taps, picked, choices, levels, [asked]] = await Promise.all([
    userId && answered ? getTaps(userId) : NO_TAPS,
    userId ? getInOrders(userId, prefs, locale, now) : NOTHING_PICKED,
    loadPreferenceChoices(), listLevels(locale),
    // A plan from an older link
    userId && isId(params.plan) ? getPlans(userId, [params.plan], locale) : [],
  ]);

  // The first deadline of the order that is still ahead
  const deadline = picked.meals.flatMap((meal) => meal.dishes).map((dish) => dish.orderDeadline)
    .filter((at) => at > now).sort((a, b) => a.getTime() - b.getTime())[0];

  return (
    <ChatScreen
      set={prefs.suggestionsEnabled ? await loadSet(prefs, taps, picked, choices, levels, now) : null}
      deadline={deadline ? m.dateTime(deadline) : null}
      chosen={{ levels: taps.levels, kinds: taps.kinds }}
      levels={levels.map(({ id, name }) => ({ id, name }))}
      prefs={prefs}
      answered={taps.allergensAnswered}
      choices={choices}
    >
      {asked && (
        <div className={styles.asked}>
          <PlanCard plan={asked} now={now} save={save} />
          <Link className="chip" href="/chat">{m.plan.toCurrent}</Link>
        </div>
      )}
    </ChatScreen>
  );
}
