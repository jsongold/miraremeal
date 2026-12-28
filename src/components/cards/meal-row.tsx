import Image from "next/image";
import Link from "next/link";
import type { Offer } from "@/lib/types";
import styles from "./cards.module.css";

export function MealImage({ src, width }: { src: string | null; width: number }) {
  const height = Math.round((width * 13) / 18);
  return src ? <Image src={src} alt="" width={width} height={height} /> : <span style={{ width, height }} />;
}

export function MealName({ offer, href, children }: { offer: Offer; href?: string; children?: React.ReactNode }) {
  return (
    <div className={styles.name}>
      {href ? <Link className={styles.nameLink} href={href} scroll={false}>{offer.name}</Link> : offer.name}
      <div className={styles.details}>
        {children}
        <span>{offer.providerName}</span> <span>{Math.round(offer.kcal)}kcal</span>
      </div>
    </div>
  );
}
