'use client';

import { Icon } from '@/components/ui/icons';

// The empty-state hero: the title only. The composer sits right under it,
// mid-page, and the "what is moving" tabs follow (AskTrending, rendered by
// AskWorkspace). The grounding paragraph, the typing example pill and the
// "Where do I start?" link moved out on 2026-11-12 (the link now heads the
// tabs). Locked visitors see the sign-in panel where the composer sits. On
// phones the tabs are hidden and the Atlas mark sits over the title. Since the
// chat became the home page (2026-12-06) the headline is a greeting, built on
// the server so it never mismatches on hydration; "Atlas" is the fallback.
export default function AskStarters({ greeting }: { greeting?: string }) {
  return (
    <div className="ask-hero">
      <span className="ask-hero-mark" aria-hidden="true"><Icon name="globe" size={20} /></span>
      <h1>{greeting || 'Halftone'}</h1>
    </div>
  );
}
