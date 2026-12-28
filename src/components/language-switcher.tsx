import { chooseLocale } from "@/lib/i18n/actions";
import { LOCALE_NAMES, LOCALES } from "@/lib/i18n/locales";
import { getLocale, getMessages } from "@/lib/i18n/server";

/** ほかの言語に切り替えるボタン */
export async function LanguageSwitcher() {
  const [current, m] = await Promise.all([getLocale(), getMessages()]);
  return (
    <form className="languages" action={chooseLocale} role="group" aria-label={m.app.language}>
      {LOCALES.filter((locale) => locale !== current).map((locale) => (
        <button key={locale} className="chip" name="locale" value={locale} lang={locale}>
          {LOCALE_NAMES[locale]}
        </button>
      ))}
    </form>
  );
}
