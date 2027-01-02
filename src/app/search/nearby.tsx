"use client";

import { useEffect, useState } from "react";
import { metersBetween, type Place } from "@/lib/distance";
import { useMessages } from "@/lib/i18n/client";
import styles from "./search.module.css";

/** Shops farther than this are not nearby */
const MAX_METERS = 30_000;
const SHOWN = 12;

type State = { place: Place } | "ask" | "locating" | "denied" | "failed";

/** Kept while the app is open, so that coming back does not ask the device again */
let known: Place | null = null;

/** Dishes to pick up, nearest shop first. The place of the person stays on the device, so the distances are worked out here */
export function NearbyDishes<T extends { shop: Place }>({ dishes, children }: {
  dishes: T[]; /** Shows the ones that are near */ children: (near: (T & { meters: number })[]) => React.ReactNode;
}) {
  const m = useMessages().search.nearby;
  const [state, setState] = useState<State>(known ? { place: known } : "ask");

  function locate() {
    if (!navigator.geolocation) return setState("failed");
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => {
        known = { latitude, longitude };
        setState({ place: known });
      },
      (error) => setState(error.code === error.PERMISSION_DENIED ? "denied" : "failed"),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  // Someone who allowed it before does not have to tap again. Browsers that cannot tell keep the button
  useEffect(() => {
    if (known) return;
    navigator.permissions?.query({ name: "geolocation" }).then(({ state }) => { if (state === "granted") locate(); }, () => {});
  }, []);

  const near = typeof state === "object" ? dishes.map((dish) => ({ ...dish, meters: metersBetween(state.place, dish.shop) }))
    .filter(({ meters }) => meters <= MAX_METERS).sort((a, b) => a.meters - b.meters).slice(0, SHOWN) : [];

  if (near.length > 0) return children(near);
  return (
    <div className={styles.locate}>
      <p role="status">{typeof state === "object" ? m.none : m.states[state]}</p>
      {typeof state !== "object" && <button type="button" className="chip" disabled={state === "locating"} onClick={locate}>{m.use}</button>}
    </div>
  );
}

export function Nearby({ dishes }: { dishes: { id: string; shop: Place; card: React.ReactNode }[] }) {
  const m = useMessages().search.nearby;
  return (
    <section className={styles.group} aria-label={m.title}>
      <h2>{m.title}</h2>
      <NearbyDishes dishes={dishes}>
        {(near) => (
          <ul className={styles.row}>
            {near.map(({ id, meters, card }) => <li key={id} className={styles.card}>{card}<b className={styles.distance}>{m.distance(meters)}</b></li>)}
          </ul>
        )}
      </NearbyDishes>
    </section>
  );
}
