import { type InPlan, ItemDetails } from "@/app/items/[offerId]/item-details";
import { loadItem } from "@/app/items/[offerId]/load-item";
import { CloseSheetButton, Sheet } from "@/components/sheet";

/** Item details over Chat. Opening the same address directly or reloading shows the full page */
export default async function ItemSheet({ params, searchParams }: {
  params: Promise<{ offerId: string }>; searchParams: Promise<InPlan>;
}) {
  const { offerId } = await params;
  const { name } = await loadItem(offerId);
  return (
    <Sheet label={name}>
      <ItemDetails offerId={offerId} inPlan={await searchParams} inChat><CloseSheetButton /></ItemDetails>
    </Sheet>
  );
}
