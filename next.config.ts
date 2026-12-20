import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Pin the workspace root (a stray parent-dir lockfile otherwise confuses inference).
  turbopack: {
    root: path.resolve("."),
  },
  // A page loaded ahead of a click (components/shell/IntentPrefetch.tsx) is
  // kept for 30 seconds, not the default five minutes: the pages read live
  // data, and a click follows a hover within a second or two anyway.
  experimental: {
    staleTimes: { static: 30 },
  },
  // Clickjacking: no page of this site may be framed by another origin (or by
  // itself), so a sign-in form or an admin button can never sit under a
  // decoy (ASVS 3.4.6). The site frames nothing of its own (the paper reader
  // frames arXiv, which is outbound). The sign-in and setup pages also send
  // no Referer, so nothing about them leaks to a page they link to.
  async headers() {
    const noFrame = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ];
    const noReferrer = [{ key: "Referrer-Policy", value: "no-referrer" }];
    return [
      { source: "/:path*", headers: noFrame },
      { source: "/login", headers: noReferrer },
      { source: "/login/:path*", headers: noReferrer },
      { source: "/account", headers: noReferrer },
      { source: "/account/:path*", headers: noReferrer },
    ];
  },
  // The chat moved to the home page on 2026-12-06: /ask (bookmarks, the old
  // installed app, shared ?q= links) lands there. Next carries the query
  // string across, so /ask?q=... still seeds a first turn. 307, not 308, so
  // browsers do not cache it forever while the home settles.
  async redirects() {
    return [
      { source: "/ask", destination: "/", permanent: false },
      // The review desk, console and digest went on 2026-12-18: Preprint
      // publishes on its own and the switches moved to Settings.
      { source: "/research/queue", destination: "/research", permanent: false },
      { source: "/research/digest", destination: "/research", permanent: false },
      { source: "/research/console", destination: "/research/settings", permanent: false },
    ];
  },
  // The PDF routes read the embedded font binaries at runtime (Font.register with
  // fs paths); the tracer can't see through that, so include them explicitly.
  outputFileTracingIncludes: {
    "/reports/sheet/[id]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/reports/[id]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/thesis-report/[id]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/costs/deck/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/ingestion/deck/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/education/[slug]/deck/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/blotter/[day]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/blotter/[day]/deck/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/intel/deck/[day]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/savant/[week]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/field-reports/[id]/pdf": ["./lib/pdf/fonts/*.ttf"],
    "/opengraph-image": ["./lib/pdf/fonts/*.ttf"],
    "/twitter-image": ["./lib/pdf/fonts/*.ttf"],
    // The "Apply pending migrations" button reads these files at run time
    // (lib/migrations.ts).
    "/research/settings": ["./supabase/migrations/*.sql"],
  },
};

export default nextConfig;
