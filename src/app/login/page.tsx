import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { read } from "@/api/page";
import { BackButton } from "@/components/back-button";
import { BackToMe } from "@/components/back-to-me";
import { MealImage } from "@/components/cards/meal-row";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { afterLogin, pagePath } from "@/lib/next-path";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

const MEALS = ["saba", "ebi", "soboro", "bibimbap", "sake", "tofu", "butashabu", "kurozu"];
// Five rows of three trays, enough to cover the area behind the sheet on tall screens
const TABLE = [...MEALS, ...MEALS].slice(0, 15);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).login.pageTitle };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [{ email, isDevLogin }, messages, params] = await Promise.all([read("GET /session"), getMessages(), searchParams]);
  const planId = isId(params.plan) ? params.plan : null;
  const next = pagePath(params.next);
  if (email) redirect(afterLogin({ plan: planId, next }));
  const m = messages.login;
  const plan = planId ? await read("GET /plans/:id", { params: { id: planId }, query: { locale: await getLocale() } }) : null;
  const form = <LoginForm linkFailed={params.error === "link"} plan={planId} next={next} />;
  const notes = (
    <>
      <p className="muted">{m.returning}</p>
      {isDevLogin && <p className={`muted ${styles.devNote}`}>{m.devNote}</p>}
    </>
  );
  // While ordering, show the chosen plan and ask for signup
  if (plan) {
    const dishes = plan.meals.flatMap((meal) => meal.dishes);
    const first = plan.meals[0]?.date ?? plan.weekStart;
    return (
      <main className={styles.page}>
        <div className={styles.order}>
          <BackButton fallback={`/chat#${plan.groupId}`} />
          <h1>{m.orderTitle}</h1>
          <p>{m.orderLead}</p>
          <div className={`card ${styles.plan}`}>
            <div className={styles.pictures}>
              {dishes.map((dish, i) => <MealImage key={i} src={dish.image} width={56} />)}
            </div>
            <div className={styles.summary}>
              <span>{messages.orders.planTitle(first, plan.meals.at(-1)?.date ?? first, dishes.length)}</span>
              <b>{messages.yen(plan.total)}</b>
            </div>
          </div>
          {form}
          {notes}
        </div>
      </main>
    );
  }
  return (
    <main className={styles.page}>
      <div className={styles.table}>
        <div className={styles.trays}>
          {TABLE.map((meal, i) => (
            <Image key={i} src={`/meals/${meal}.svg`} alt="" width={250} height={181} loading="eager" />
          ))}
        </div>
      </div>
      <div className={styles.sheet}>
        <div className={styles.header}>
          <p className={styles.brand}>MiraReMeal</p>
          <BackToMe />
        </div>
        <h1 className={styles.title}>{m.headline}</h1>
        {form}
        {notes}
      </div>
    </main>
  );
}
