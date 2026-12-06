import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk, JetBrains_Mono, Anton } from "next/font/google";
import "./globals.css";
import ChromeGate from "@/components/ChromeGate";
import Header from "@/components/Header";
import { Analytics } from "@vercel/analytics/next";
import { ATLAS_ONE_LINER } from "@/lib/brand";

// Variable fonts: the design system uses non-standard display weights (620/640/660/680),
// which only render correctly from a variable axis — so load these as variable, no fixed weight.
const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

// The broadsheet headline voice (Console Broadsheet redesign): one weight, used only
// for editorial headlines and big numerals via --font-headline. Never bolded.
const anton = Anton({
  variable: "--font-anton",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "The AI Atlas",
  description: ATLAS_ONE_LINER,
  metadataBase: new URL(process.env.APP_BASE_URL ?? "http://localhost:3000"),
  openGraph: {
    siteName: "The AI Atlas",
    type: "website",
    title: "The AI Atlas",
    description: ATLAS_ONE_LINER,
  },
  appleWebApp: { capable: true, title: "Atlas", statusBarStyle: "default" },
  // 180x180 and opaque: iOS fills transparent pixels with black, and it keeps
  // the icon it captured when the app was added (changing it needs a re-add).
  icons: { apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
  twitter: {
    card: "summary_large_image",
    title: "The AI Atlas",
    description: ATLAS_ONE_LINER,
  },
};

// Without this, mobile browsers assume a ~980px layout viewport and shrink-to-fit —
// which means none of the ≤720px responsive rules ever fire on a real phone. Make the
// layout viewport the device width so the mobile CSS actually applies. No maximum-scale
// or user-scalable:false — pinch-zoom stays available for accessibility.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Set the saved theme before first paint to avoid a light→dark flash. Also
// marks the installed iPhone web app (navigator.standalone, iOS only): it
// draws to the bottom edge under the home bar while reporting a zero safe
// area, so --safe-bottom (tokens.css) reserves that strip itself.
const themeInit = `(function(){try{var s=JSON.parse(localStorage.getItem("atlas-console")||"{}");if(s&&s.theme==="dark")document.documentElement.setAttribute("data-theme","dark");}catch(e){}try{if(window.navigator.standalone===true)document.documentElement.setAttribute("data-standalone","");}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${schibsted.variable} ${jetbrains.variable} ${anton.variable} h-full`}>
      <body className="dir-console app min-h-full" data-dir="console">
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        {/* First tab stop: keyboard users skip the rail and header bar. The
            target is a zero-size node, not a wrapper, because pages such as
            the chat home style themselves as direct children of <body>. */}
        <a className="skip-link" href="#main">Skip to content</a>
        {/* The chrome renders here, once, so it survives client navigation
            (pages used to render <Header> themselves and the rail remounted
            on every click). ChromeGate hides it on the chromeless routes. */}
        <ChromeGate>
          <Header />
        </ChromeGate>
        <div id="main" tabIndex={-1} />
        {children}
        {/* Vercel Web Analytics: cookieless page views into the Vercel dashboard.
            Disclosed on /about/data-handling. */}
        <Analytics />
      </body>
    </html>
  );
}
