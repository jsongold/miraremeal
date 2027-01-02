import { create } from "qrcode";
import type { Answer } from "@/api/call";
import { read } from "@/api/page";
import { MealImage } from "@/components/cards/meal-row";
import { QrCode } from "@/components/qr-code";
import type { Messages } from "@/lib/i18n/messages";
import { getOrigin } from "@/lib/origin";
import type { Locale } from "@/lib/i18n/locales";
import styles from "./pickup-card.module.css";

/** The code and what is needed to pick a dish up and eat it safely. Shown to the buyer, and to those with the link */
export async function PickupCard({ pickup, m, locale }: { pickup: Answer<"GET /pickups/:token">; m: Messages; locale: Locale }) {
  const t = m.orders.pickup;
  const names = new Map((await read("GET /allergens", { query: { locale } })).map((a) => [a.id, a.name]));
  const usable = pickup.status === "valid";
  return (
    <section className={styles.card}>
      {usable ? (
        <>
          <p>{t.show}</p>
          <QrCode qr={create(`${await getOrigin()}${pickup.sharePath}`, { errorCorrectionLevel: "M" })} label={t.title} size={240} />
          <p className={styles.number}><span>{t.number}</span><b>{pickup.number}</b></p>
        </>
      ) : <p role="status"><b>{t.states[pickup.status]}</b></p>}
      <div className={styles.dish}>
        <MealImage src={pickup.image} width={72} />
        <div>
          <b>{pickup.name}</b>
          <p>{m.orders.window(pickup.start, pickup.end)}</p>
          <p>{t.place(pickup.providerName, pickup.providerAddress)}</p>
        </div>
      </div>
      <p><b>{t.allergens(m.list(pickup.allergens.map((id) => names.get(id) ?? id)))}</b></p>
      <p><b>{m.orders.consumeBy(m.dateTime(pickup.consumeBy))}</b></p>
      {pickup.needsCooking && <p>{t.cook}</p>}
    </section>
  );
}
