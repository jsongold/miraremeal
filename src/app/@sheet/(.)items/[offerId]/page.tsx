import { ItemDetails } from "@/app/items/[offerId]/item-details";
import { loadItem } from "@/app/items/[offerId]/load-item";
import { CloseSheetButton, Sheet } from "@/components/sheet";

/** Item details over the screen that opened them. Opening the same address directly or reloading shows the full page */
export default async function ItemSheet({ params }: { params: Promise<{ offerId: string }> }) {
  const { offerId } = await params;
  const { item: { name } } = await loadItem(offerId);
  return (
    <Sheet label={name}>
      <ItemDetails offerId={offerId} inSheet><CloseSheetButton /></ItemDetails>
    </Sheet>
  );
}
