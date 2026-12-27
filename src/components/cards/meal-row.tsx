import Image from "next/image";
import type { Offer } from "@/lib/types";
import styles from "./cards.module.css";

export function MealImage({ src, width }: { src: string | null; width: number }) {
  const height = Math.round((width * 13) / 18);
  return src ? <Image src={src} alt="" width={width} height={height} /> : <span style={{ width, height }} />;
}

export function MealName({ offer, children }: { offer: Offer; children?: React.ReactNode }) {
  return (
    <div className={styles.name}>
      {offer.name}
      <div className={styles.details}>
        {children}
        <span>{offer.providerName}</span> <span>{Math.round(offer.kcal)}kcal</span>
      </div>
    </div>
  );
}
