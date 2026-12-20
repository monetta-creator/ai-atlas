'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';

// Loads a page the moment the pointer settles on a link to it, so the click
// that follows shows the page instead of a wait. Every page here renders on
// the server per request (cookies + database), which Next will not prefetch
// on its own past the loading boundary; a "full" prefetch asks for the whole
// page (router.prefetch alone only repeats the partial one in this Next). The pointer usually rests on a link for 200 to 400ms before the
// click, about what a page takes, so most clicks land on a finished page.
// One listener on the document covers every link on the site; nothing is
// fetched until a person shows intent, so a page full of links costs nothing.
// A prefetched page is kept for 30 seconds (staleTimes.static in
// next.config.ts), and any save clears it (revalidatePath in the actions).

const DWELL_MS = 70;
// A little under the 30 seconds the router keeps a prefetched page.
const FRESH_MS = 25_000;
// Never prefetched: route handlers (they would run for nothing: PDFs, the
// share and dataset-key entry routes, the API), sign-in, and files.
const SKIP = /^\/(?:api|share|login|unsubscribe|datasets\/enter)(?:\/|$)|\/pdf\/?$|\.[a-z0-9]{2,5}$/i;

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

function due(path: string): boolean {
  const now = Date.now();
  const last = asked.get(path);
  if (last !== undefined && now - last < FRESH_MS) return false;
  asked.set(path, now);
  if (asked.size > 200) {
    for (const [k, t] of asked) if (now - t >= FRESH_MS) asked.delete(k);
  }
  return true;
}

function savesData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return c?.saveData === true;
}

export default function IntentPrefetch() {
  const router = useRouter();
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
  return null;
}
