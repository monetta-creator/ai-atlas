'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';

// Loads a page the moment the pointer settles on a link to it, so the click
// that follows shows the page instead of a wait. Every page here renders on
// the server per request (cookies + database), which Next will not prefetch
// on its own past the loading boundary; a "full" prefetch asks for the whole
// page (router.prefetch alone only repeats the partial one in this Next).
// One listener on the document covers every link on the site; nothing is
// fetched until a person shows intent, so a page full of links costs nothing.
//
// The router keeps a prefetched page for five minutes (its default; do not
// shorten staleTimes.static: the same clock expires the route maps, and a
// hover then has to fetch the map before the page, which loses the race with
// the click, measured 2026-12-20). So a page seen in the last five minutes
// opens at once from that copy. To keep it honest, arriving on a copy older
// than 30 seconds asks the server again in the background: the page shows
// immediately and settles on fresh data a moment later, with no loading state.
// That refresh drops the router's other page copies too (router.refresh
// clears all prefetched data and keeps the route maps), as does any save
// (revalidatePath in the actions); the next hover simply loads them again.

const DWELL_MS = 50;
// The router's keep time for a prefetched page (Next's default).
const KEEP_MS = 5 * 60_000;
// A copy older than this is refreshed on arrival.
const FRESH_MS = 30_000;
// The same link is not asked for twice inside this.
const AGAIN_MS = 2_000;
// Never prefetched: route handlers (they would run for nothing: PDFs, the
// share and dataset-key entry routes, the API), sign-in, and files.
const SKIP = /^\/(?:api|share|login|unsubscribe|datasets\/enter)(?:\/|$)|\/pdf\/?$|\.[a-z0-9]{2,5}$/i;

// When the router's copy of each page was fetched, as far as this file knows.
// A save or a refresh can make the real copy newer; that only costs one
// refresh that was not needed.
const fetched = new Map<string, number>();
const asked = new Map<string, number>();

// The site path a link leads to, or null when it is not worth loading ahead.
function pathOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const a = target.closest('a[href]');
  if (!(a instanceof HTMLAnchorElement)) return null;
  if (a.origin !== window.location.origin) return null;
  if (a.target && a.target !== '_self') return null;
  if (a.hasAttribute('download') || a.dataset.prefetch === 'off') return null;
  if (SKIP.test(a.pathname)) return null;
  if (a.pathname === window.location.pathname && a.search === window.location.search) return null;
  return a.pathname + a.search;
}

// True when the link should be asked for now. Also notes the fetch time when
// this call is the one that fills the router's copy.
function due(path: string): boolean {
  const now = Date.now();
  const last = asked.get(path);
  if (last !== undefined && now - last < AGAIN_MS) return false;
  asked.set(path, now);
  const copy = fetched.get(path);
  if (copy === undefined || now - copy >= KEEP_MS) fetched.set(path, now);
  if (asked.size > 300) {
    for (const [k, t] of asked) if (now - t >= AGAIN_MS) asked.delete(k);
    for (const [k, t] of fetched) if (now - t >= KEEP_MS) fetched.delete(k);
  }
  return true;
}

// True when the page just arrived on was drawn from a copy past FRESH_MS.
function arrivedStale(path: string): boolean {
  const now = Date.now();
  const copy = fetched.get(path);
  if (copy === undefined || now - copy < FRESH_MS) return false;
  fetched.set(path, now);
  return true;
}

function savesData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return c?.saveData === true;
}

export default function IntentPrefetch() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || savesData()) return;
    let timer: number | undefined;
    let waiting: string | null = null;
    const go = (path: string) => { if (due(path)) router.prefetch(path, { kind: PrefetchKind.FULL }); };
    const cancel = () => { window.clearTimeout(timer); waiting = null; };
    const onOver = (e: MouseEvent) => {
      const path = pathOf(e.target);
      if (path === waiting) return;
      cancel();
      if (!path) return;
      waiting = path;
      timer = window.setTimeout(() => { waiting = null; go(path); }, DWELL_MS);
    };
    // A finger or a key press is intent already: no dwell.
    const onNow = (e: Event) => { const path = pathOf(e.target); if (path) go(path); };
    document.addEventListener('mouseover', onOver, { passive: true });
    document.addEventListener('touchstart', onNow, { passive: true });
    document.addEventListener('focusin', onNow);
    return () => {
      cancel();
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('touchstart', onNow);
      document.removeEventListener('focusin', onNow);
    };
  }, [router]);

  // Arriving on an old copy: ask again, quietly.
  useEffect(() => {
    if (arrivedStale(pathname + window.location.search)) router.refresh();
  }, [pathname, router]);

  return null;
}
