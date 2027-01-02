import { getChoices, getMe } from "@/app/load";
import { AllergenPicker } from "@/app/me/allergens/allergen-picker";
import { readNext } from "@/app/me/allergens/path";
import { Sheet } from "@/components/sheet";
import { getMessages } from "@/lib/i18n/server";

/** The allergen picker over the screen that opened it, which stays where it was */
export default async function AllergensSheet({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const [{ prefs, allergensAnswered }, { allergens }, { next }, m] = await Promise.all([getMe(), getChoices(), searchParams, getMessages()]);
  return (
    <Sheet compact label={m.me.leaveOut}>
      <AllergenPicker allergens={allergens} excluded={prefs.excludedAllergens} answered={allergensAnswered} next={readNext(next)} inSheet />
    </Sheet>
  );
}
