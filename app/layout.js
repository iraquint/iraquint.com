import { Barlow_Condensed, Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

// Three faces: a condensed italic for anything that should feel fast, Geist
// for reading, and a mono for the race clock. The 3D scene draws its banners
// and jumbotron with the same faces, through these CSS variables.
const display = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700", "800"], style: ["normal", "italic"], variable: "--font-display" });
const body = Geist({ subsets: ["latin"], variable: "--font-body" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-mono" });

const TITLE = "Ira Quint";
const DESCRIPTION = "Ira Quint, full-stack product engineer in Washington, D.C. Run a lap of the track through my career.";

export const metadata = {
  metadataBase: new URL("https://www.iraquint.com"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: TITLE, type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport = { themeColor: "#0a0b10" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
