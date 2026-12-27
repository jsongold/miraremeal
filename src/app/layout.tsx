import type { Metadata, Viewport } from "next";
import { Noto_Sans_JP, Yusei_Magic } from "next/font/google";
import "./globals.css";

const sans = Noto_Sans_JP({ weight: ["400", "500", "700"], preload: false, variable: "--font-sans" });
const tape = Yusei_Magic({ weight: "400", preload: false, variable: "--font-tape" });

export const metadata: Metadata = {
  title: { default: "MiraReMeal", template: "%s | MiraReMeal" },
  description: "近くのお店の食事を、1週間分まとめて予約できます。",
};

export const viewport: Viewport = { themeColor: "#ffffff", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" className={`${sans.variable} ${tape.variable}`}>
      <body>
        <div className="screen">{children}</div>
      </body>
    </html>
  );
}
