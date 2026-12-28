import type { Metadata, Viewport } from "next";
import { Noto_Sans_JP } from "next/font/google";
import { LocaleProvider } from "@/lib/i18n/client";
import { getLocale, getMessages } from "@/lib/i18n/server";
import "./globals.css";

const sans = Noto_Sans_JP({ weight: ["400", "500", "700"], preload: false, variable: "--font-sans" });

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { default: "MiraReMeal", template: "%s | MiraReMeal" },
    description: (await getMessages()).app.description,
  };
}

export const viewport: Viewport = { themeColor: "#ffffff", interactiveWidget: "resizes-content" };

/** Every screen, with item details and the allergen picker in a sheet on top (see @sheet) */
export default async function RootLayout({ children, sheet }: { children: React.ReactNode; sheet: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={sans.variable}>
      <body>
        <LocaleProvider locale={locale}>
          <div className="screen">{children}{sheet}</div>
        </LocaleProvider>
      </body>
    </html>
  );
}
