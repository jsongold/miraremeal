import { AllergenPicker } from "@/app/me/allergens/allergen-picker";
import { loadAllergens } from "@/app/me/allergens/load";
import { readNext } from "@/app/me/allergens/path";
import { Sheet } from "@/components/sheet";
import { getMessages } from "@/lib/i18n/server";

/** The allergen picker over the screen that opened it, which stays where it was */
export default async function AllergensSheet({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const [loaded, { next }, m] = await Promise.all([loadAllergens(), searchParams, getMessages()]);
  return (
    <Sheet compact label={m.me.leaveOut}>
      <AllergenPicker {...loaded} next={readNext(next)} inSheet />
    </Sheet>
  );
}
