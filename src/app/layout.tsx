import type { Metadata, Viewport } from "next";
import { Noto_Sans_JP, Yusei_Magic } from "next/font/google";
import { LocaleProvider } from "@/lib/i18n/client";
import { getLocale, getMessages } from "@/lib/i18n/server";
import "./globals.css";

const sans = Noto_Sans_JP({ weight: ["400", "500", "700"], preload: false, variable: "--font-sans" });
const tape = Yusei_Magic({ weight: "400", preload: false, variable: "--font-tape" });

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { default: "MiraReMeal", template: "%s | MiraReMeal" },
    description: (await getMessages()).app.description,
  };
}

export const viewport: Viewport = { themeColor: "#ffffff", interactiveWidget: "resizes-content" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${sans.variable} ${tape.variable}`}>
      <body>
        <LocaleProvider locale={locale}>
          <div className="screen">{children}</div>
        </LocaleProvider>
      </body>
    </html>
  );
}
