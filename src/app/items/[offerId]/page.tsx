import type { Metadata } from "next";
import { BackButton } from "@/components/back-button";
import { ItemDetails } from "./item-details";
import { loadItem } from "./load-item";

type Props = PageProps<"/items/[offerId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await loadItem((await params).offerId)).name };
}

/** The full page, when opened directly or from Search */
export default async function ItemPage({ params, searchParams }: Props) {
  return <ItemDetails offerId={(await params).offerId} inPlan={await searchParams}><BackButton fallback="/search" /></ItemDetails>;
}
