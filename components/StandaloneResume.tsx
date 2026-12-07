'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// The installed iPhone web app (Add to Home Screen) has no reload control and
// no pull to refresh, and iOS keeps it suspended for hours: reopening it
// showed the page as it was when it was last left. Back in the foreground
// after ten minutes or more, it refreshes the server data in place (client
// state such as a chat thread or a half-filled form is kept). Safari tabs and
// desktops are untouched.
const STALE_MS = 10 * 60_000;

export default function StandaloneResume() {
  const router = useRouter();
  useEffect(() => {
    if ((window.navigator as Navigator & { standalone?: boolean }).standalone !== true) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= STALE_MS) { hiddenAt = 0; router.refresh(); }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [router]);
  return null;
}
