import "server-only";
import { cache } from "react";
import { read } from "@/api/page";
import { getLocale } from "@/lib/i18n/server";

export const loadItem = cache(async (offerId: string) =>
  read("GET /items/:id", { params: { id: offerId }, query: { locale: await getLocale() } }));
