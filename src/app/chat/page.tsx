import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { deadlineText, PlanCard } from "@/components/cards/plan-card";
import { ensureWeeklySuggestion, getCardDishes, getCurrentSuggestion, getMenuNames, previewWeek } from "@/lib/chat";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { listLevels } from "@/lib/offers";
import { EFFORTS } from "@/lib/options";
import { getTaps, NO_TAPS } from "@/lib/preferences";
import { getPlans } from "@/lib/proposals";
import type { Offer } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { save } from "./actions";
import styles from "./chat.module.css";
import { ChatScreen, type Suggestion } from "./chat-screen";
import { isId } from "./ids";
import { loadPreferenceChoices } from "./load-choices";
import type { Dish } from "./tap-card";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

const toDish = ({ id, menuId, name, image, price }: Offer): Dish => ({ offerId: id, menuId, name, image, price });

export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  // Older addresses of the allergen picker. The order review still sends people to ?ask=<plan>
  const { ask, change } = await searchParams;
  if (ask !== undefined) redirect(allergensPath(isId(ask) ? `/checkout/${ask}` : undefined));
  if (change === "allergens") redirect(allergensPath());

  const [{ userId, prefs, answered }, locale, m, params] = await Promise.all([getViewer(), getLocale(), getMessages(), searchParams]);
  const now = new Date();
  const taps = userId && answered ? await getTaps(userId) : NO_TAPS;
  if (userId && answered) await ensureWeeklySuggestion(userId, prefs, now, taps);
  const stored = userId ? await getCurrentSuggestion(userId, locale, now) : null;
  // Until something is stored, show a week from the current settings. Opening Plan does not store it
  const plan = stored?.plan ?? (await previewWeek(prefs, locale, now, taps));
  const marked = [...taps.likes, ...taps.avoids];
  const [choices, levels, cards, names, [asked]] = await Promise.all([
    loadPreferenceChoices(), listLevels(locale), getCardDishes(prefs, plan?.weekStart ?? null, locale, now), getMenuNames(marked, locale),
    // A plan opened from Orders or an old link, when it is not the current one
    userId && isId(params.plan) && params.plan !== stored?.plan.groupId ? getPlans(userId, [params.plan], locale) : [],
  ]);

  const inPlan = new Set(plan?.meals.flatMap((meal) => meal.dishes.map((d) => d.menuId)));
  const out = taps.likes.flatMap((id) => (inPlan.has(id) ? [] : names[id] ?? []));
  const needsMore = levels.some(({ id, effort }) =>
    taps.levels.includes(id) && EFFORTS.indexOf(effort) > EFFORTS.indexOf(prefs.maxEffort));
  const excluded = choices.allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name);
  const notice = plan?.notice;
  const edited = notice?.action === "edit" && notice.found && !notice.movedFrom
    ? plan?.meals.find((meal) => meal.date === notice.date && meal.mealTime === notice.mealTime) : null;
  const suggestion: Suggestion | null = plan && {
    proposalId: stored ? plan.proposalId : null,
    groupId: plan.groupId,
    items: plan.meals.map((meal) => ({
      ...toDish(meal.dishes[0]!),
      price: meal.price,
      extras: meal.dishes.slice(1).map(({ id, name }) => ({ id, name })),
      edit: stored ? `/chat/${plan.proposalId}/${meal.date}-${meal.mealTime}` : null,
    })),
    total: plan.total,
    saved: plan.saved,
    changed: edited ? [edited.dishes[0]!.menuId] : [],
    raise: stored?.shortage?.raise?.budget ?? null,
    notes: [
      ...(plan.missing > 0 && stored?.shortage ? m.talk.shortage({ ...stored.shortage, missing: plan.missing }) : []),
      ...(out.length > 0 ? [m.plan.notFitting(out)] : []),
      ...(needsMore ? [m.plan.effortRaised] : []),
      m.plan.leftOut(taps.allergensAnswered ? excluded : null),
      m.cards.withShipping(plan.shipping),
      deadlineText(plan.meals, now, m),
    ],
  };

  return (
    <ChatScreen
      suggestion={suggestion}
      taps={taps}
      names={names}
      cards={{ dishes: cards.dishes.map(toDish), fat: cards.fat && { light: toDish(cards.fat.light), rich: toDish(cards.fat.rich) } }}
      levels={levels.map(({ id, name }) => ({ id, name }))}
      prefs={prefs}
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
