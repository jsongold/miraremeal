import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { isId } from "@/app/chat/ids";
import { getLocale } from "@/lib/i18n/server";
import { getOfferDetails } from "@/lib/offers";

export const loadItem = cache(async (offerId: string) => {
  const item = isId(offerId) ? await getOfferDetails(offerId, await getLocale()) : null;
  return item ?? notFound();
});
