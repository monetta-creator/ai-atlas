// The app-wide route-transition boundary. Every page is force-dynamic (cookies
// + DB on each request), so this paints while the server renders. The chrome
// (sidebar + toolbar) lives in the root layout and stays mounted across the
// navigation, so this only covers the content area. It shows nothing for the
// first quarter second (most pages arrive inside that, more so since links
// load on hover: components/shell/IntentPrefetch.tsx), then a thin moving bar
// under the toolbar. The word is for screen readers only. Styles: `.route-loading`
// in app/styles/shell.css; scripts/test-route-loading.mjs keeps the two together
// (the sheet was dropped once, 2026-12-06, and the bare word showed on every click).
export default function Loading() {
  return (
    <div className="route-loading" role="status">
      <div className="route-loading__bar" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
