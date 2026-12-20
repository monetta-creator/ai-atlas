import type { Metadata, Viewport } from "next";
import "./globals.css";
import ChromeGate from "@/components/ChromeGate";
import StandaloneResume from "@/components/StandaloneResume";
import IntentPrefetch from "@/components/shell/IntentPrefetch";
import Header from "@/components/Header";
import { Analytics } from "@vercel/analytics/next";
import { ONE_LINER } from "@/lib/brand";

// Type is the system face (SF Pro on a Mac, the platform UI face elsewhere):
// tokens.css --font-ui / --font-text / --font-display / --font-mono. No web
// fonts load for the app chrome; the Savant and report covers load their own
// script face in their subtrees.

export const metadata: Metadata = {
  title: "Halftone",
  description: ONE_LINER,
  metadataBase: new URL(process.env.APP_BASE_URL ?? "http://localhost:3000"),
  openGraph: {
    siteName: "Halftone",
    type: "website",
    title: "Halftone",
    description: ONE_LINER,
  },
  appleWebApp: { capable: true, title: "Halftone", statusBarStyle: "default" },
  // 180x180 and opaque: iOS fills transparent pixels with black, and it keeps
  // the icon it captured when the app was added (changing it needs a re-add).
  icons: { apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
  twitter: {
    card: "summary_large_image",
    title: "Halftone",
    description: ONE_LINER,
  },
};

// Without this, mobile browsers assume a ~980px layout viewport and shrink-to-fit —
// which means none of the ≤720px responsive rules ever fire on a real phone. Make the
// layout viewport the device width so the mobile CSS actually applies. No maximum-scale
// or user-scalable:false — pinch-zoom stays available for accessibility.
// themeColor tints Safari's bars (and the installed app's status bar) to the
// page ground, light and dark (--bg in tokens.css).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#1E1E1E" },
  ],
};

// Appearance before first paint: Auto (follow the Mac) unless the viewer chose
// Light or Dark in the account menu (stored as {theme: "light" | "dark"} under
// atlas-console; the pre-2026-12-06 toggle wrote only "dark", which still
// applies). Also marks the installed iPhone web app (navigator.standalone):
// it draws under the home bar while reporting a zero safe area, so
// --safe-bottom (tokens.css) reserves that strip itself. In the installed app
// a same-origin PDF, download or /api JSON link would replace the app's only
// page with a file and no way back (no browser chrome): those open in a new
// sheet instead (iPhone audit, 2026-12-06).
const themeInit = `(function(){try{var s=JSON.parse(localStorage.getItem("atlas-console")||"{}");if(s&&(s.theme==="dark"||s.theme==="light"))document.documentElement.setAttribute("data-theme",s.theme);}catch(e){}try{if(window.navigator.standalone===true){document.documentElement.setAttribute("data-standalone","");document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a||a.target==="_blank"||e.defaultPrevented||e.button!==0)return;var u=new URL(a.href,location.href);if(u.origin!==location.origin)return;if(/(\\/pdf|\\.pdf)$/.test(u.pathname)||a.hasAttribute("download")||u.pathname.indexOf("/api/")===0){e.preventDefault();window.open(u.href,"_blank");}},true);}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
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
        <StandaloneResume />
        <IntentPrefetch />
        <div id="main" tabIndex={-1} />
        {children}
        {/* Vercel Web Analytics: cookieless page views into the Vercel dashboard.
            Disclosed on /about/data-handling. */}
        <Analytics />
      </body>
    </html>
  );
}
