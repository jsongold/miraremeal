import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { BackToMe } from "@/components/back-to-me";
import { MealImage } from "@/components/cards/meal-row";
import { Tape } from "@/components/tape";
import { getUser, isDevLogin } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { getCurrentPlan } from "@/lib/proposals";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).login.pageTitle };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [user, messages, params] = await Promise.all([getUser(), getMessages(), searchParams]);
  const planId = isId(params.plan) ? params.plan : null;
  if (user?.email) redirect(planId ? `/checkout/${planId}` : "/me");
  const m = messages.login;
  const plan = user && planId ? await getCurrentPlan(user.id, planId, await getLocale()) : null;
  const form = <LoginForm linkFailed={params.error === "link"} plan={planId} />;
  const notes = (
    <>
      <p className="muted">{m.returning}</p>
      {isDevLogin() && <p className={`muted ${styles.devNote}`}>{m.devNote}</p>}
    </>
  );
  // 注文の途中なら、選んだ献立を見せて登録を求める
  if (plan) {
    const first = plan.meals[0]?.date ?? plan.weekStart;
    return (
      <main className={styles.page}>
        <div className={styles.order}>
          <BackButton fallback={`/chat#${plan.groupId}`} />
          <h1>{m.orderTitle}</h1>
          <p>{m.orderLead}</p>
          <div className={`card ${styles.plan}`}>
            <div className={styles.pictures}>
              {plan.meals.map((meal) => (
                <MealImage key={`${meal.date} ${meal.mealTime}`} src={meal.dishes[0]!.image} width={56} />
              ))}
            </div>
            <div className={styles.summary}>
              <span>{messages.orders.planTitle(first, plan.meals.at(-1)?.date ?? first, plan.meals.length)}</span>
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
      <div className={styles.plate}>
        <div className={styles.back}><BackToMe /></div>
        <Image className={styles.meal} src="/meals/sake.svg" alt="" width={360} height={260} priority />
        <div className={styles.tape}><Tape>{m.tape}</Tape></div>
      </div>
      <div className={styles.body}>
        <h1 className={styles.title}>MiraReMeal</h1>
        <p className={styles.lead}>{m.lead}</p>
        {form}
        {notes}
      </div>
    </main>
  );
}
