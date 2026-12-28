import { chooseLocale } from "@/lib/i18n/actions";
import { LOCALE_NAMES, LOCALES } from "@/lib/i18n/locales";
import { getLocale, getMessages } from "@/lib/i18n/server";

export async function LanguageSwitcher() {
  const [current, m] = await Promise.all([getLocale(), getMessages()]);
  return (
    <form className="languages" action={chooseLocale} role="group" aria-label={m.app.language}>
      {LOCALES.map((locale) => (
        <button key={locale} className="chip" name="locale" value={locale} lang={locale} aria-pressed={locale === current}>
          {LOCALE_NAMES[locale]}
        </button>
      ))}
    </form>
  );
}
