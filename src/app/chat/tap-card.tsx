"use client";

import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import type { CardName, Level, Taps } from "@/lib/types";
import type { TapChange } from "./actions";
import type { PreferenceChoices } from "./load-choices";
import styles from "./chat.module.css";

export type Dish = { offerId: string; menuId: string; name: string; image: string | null; price: number };
/** An item of the suggestion. extras are its side and staple, edit is null until the suggestion is stored */
export type Item = Dish & { extras: { id: string; name: string }[]; edit: string | null };
export type CardDishes = { dishes: Dish[]; fat: { light: Dish; rich: Dish } | null };

/** Everything the cards show as chosen, including taps that are still being stored */
export type Chosen = Taps & { budget: number; allergens: string[] };
/** done finishes the card with this tap */
export type OnTap = (change: TapChange, done?: boolean) => void;

const LEVEL_ICONS = { 1: "prepped", 2: "dish", 3: "set", 4: "fresh" } as const;

export function Picture({ src }: { src: string | null }) {
  return src ? <Image className={styles.picture} src={src} alt="" width={180} height={135} /> : <span className={styles.picture} />;
}

/** One dish. With x it is a dish on a card, otherwise an item of the suggestion with a link to change it */
export function Tile({ dish, item, chosen, changed, onTap }: {
  dish: Dish; item?: Item; chosen: Chosen; changed?: boolean; onTap: (mark: "like" | "avoid" | null) => void;
}) {
  const messages = useMessages();
  const m = messages.plan;
  const liked = chosen.likes.includes(dish.menuId);
  const avoided = chosen.avoids.includes(dish.menuId);
  return (
    <li className={styles.tile} data-changed={changed || undefined} data-avoided={avoided || undefined}>
      {item
        ? <Link href={`/items/${dish.offerId}`} scroll={false} aria-label={m.details(dish.name)}><Picture src={dish.image} /></Link>
        : <Picture src={dish.image} />}
      {item?.edit && (
        <Link className={styles.left} href={item.edit} aria-label={messages.cards.editMeal(dish.name)}><span><Icon name="change" size={17} /></span></Link>
      )}
      {!item && (
        <button type="button" className={styles.left} aria-pressed={avoided} aria-label={m.avoid(dish.name)}
          onClick={() => onTap(avoided ? null : "avoid")}><span><Icon name="close" size={18} /></span></button>
      )}
      <button type="button" className={styles.right} aria-pressed={liked} aria-label={m.like(dish.name)}
        onClick={() => onTap(liked ? null : "like")}><span><Icon name="heart" size={18} /></span></button>
      <div className={styles.caption}>
        {dish.name}
        {item?.extras.map((extra) => <Link key={extra.id} href={`/items/${extra.id}`} scroll={false}>＋{extra.name}</Link>)}
        <b>{messages.yen(dish.price)}</b>
      </div>
    </li>
  );
}

/** One question. Every tap counts at once, and the bar below goes to the next card */
export function TapCard({ name, cards, levels, choices, chosen, more, onMore, onTap }: {
  name: CardName; cards: CardDishes; levels: { id: Level; name: string }[]; choices: PreferenceChoices; chosen: Chosen;
  /** Whether the less common allergens are shown */
  more: boolean; onMore: () => void; onTap: OnTap;
}) {
  const messages = useMessages();
  const m = messages.plan;
  const toggled = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  switch (name) {
    case "dishes":
    case "more": {
      const three = name === "dishes" ? cards.dishes.slice(0, 3) : cards.dishes.slice(3);
      const marks = [...chosen.likes, ...chosen.avoids];
      return (
        <ul className={styles.tiles}>
          {three.map((dish) => (
            <Tile key={dish.menuId} dish={dish} chosen={chosen} onTap={(mark) =>
              // Finished once every dish has an answer
              onTap({ dish: dish.menuId, mark }, mark !== null && three.every((d) => d === dish || marks.includes(d.menuId)))} />
          ))}
        </ul>
      );
    }
    case "types":
      return (
        <div className={styles.types} role="group" aria-label={m.types}>
          {levels.map(({ id, name: level }) => (
            <button key={id} type="button" className="chip" aria-pressed={chosen.levels.includes(id)}
              onClick={() => onTap({ levels: toggled(chosen.levels, id) })}><Icon name={LEVEL_ICONS[id]} size={24} />{level}</button>
          ))}
        </div>
      );
    case "fat":
      return cards.fat && (
        <div className={styles.pair} role="group" aria-label={m.fat}>
          {(["light", "rich"] as const).map((fat) => (
            <button key={fat} type="button" aria-pressed={chosen.fat === fat}
              onClick={() => onTap({ fat: chosen.fat === fat ? null : fat }, chosen.fat !== fat)}>
              <Picture src={cards.fat![fat].image} />{m[fat]}
            </button>
          ))}
        </div>
      );
    case "budget": {
      const { budgets } = choices;
      const now = Math.max(0, budgets.findLastIndex((amount) => amount <= chosen.budget));
      const from = Math.max(0, Math.min(now - 1, budgets.length - 3));
      return (
        <div className={styles.budget} role="group" aria-label={m.budget}>
          <b>{m.one}</b>
          {budgets.slice(from, from + 3).map((amount) => (
            <button key={amount} type="button" className="chip" aria-pressed={amount === budgets[now]}
              onClick={() => onTap({ budget: amount }, true)}>{messages.yen(amount)}</button>
          ))}
          <b>{m.limit}</b>
        </div>
      );
    }
    case "allergens": {
      const rare = more || choices.allergens.some(({ id, required }) => !required && chosen.allergens.includes(id));
      return (
        <div role="group" aria-label={m.leaveOut}>
          <b className={styles.question}>{m.leaveOut}</b>
          <div className={styles.chips}>
            <button type="button" className="chip" aria-pressed={chosen.allergensAnswered && chosen.allergens.length === 0}
              onClick={() => onTap({ allergens: [], none: true }, true)}>{m.nothing}</button>
            {choices.allergens.filter(({ required }) => required || rare).map(({ id, name: allergen }) => (
              <button key={id} type="button" className="chip" aria-pressed={chosen.allergens.includes(id)}
                onClick={() => onTap({ allergens: toggled(chosen.allergens, id) })}>{allergen}</button>
            ))}
            {!rare && <button type="button" className="chip" onClick={onMore}>{m.others}</button>}
          </div>
        </div>
      );
    }
  }
}
