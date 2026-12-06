import { shareToken } from '@/lib/auth';
import { getChromeViewer } from '@/lib/chrome-viewer';
import ViewerSync from './ViewerSync';
import { getAgentPulse, getNavCounts } from '@/lib/data';
import Sidebar from './shell/Sidebar';
import Toolbar from './shell/Toolbar';
import Palette from './shell/Palette';
import JobToasts from './jobs/JobToasts';

// The window chrome (Native, 2026-12-06): sidebar, toolbar, ⌘K palette, run
// toasts. Rendered ONCE by the root layout (inside ChromeGate), so it survives
// client navigation; pages never render it. The layout re-renders only on a
// full load or after a server action that sets a cookie or revalidates
// (sign-in, sign-out, preview / edit toggles, every admin mutation), which is
// when the viewer can change. Badge counts refresh client-side on navigation
// (lib/nav-counts-client.ts); ViewerSync refreshes the chrome when the session
// changes in another tab.
export default async function Header() {
  const { admin, preview, showAdmin, editing, portal, key } = await getChromeViewer();
  // Admin-only reads, in parallel; a failed read renders the chrome without
  // badges rather than failing the page. Guests never pay for these.
  const [counts, agentPulse] = showAdmin
    ? await Promise.all([getNavCounts().catch(() => null), getAgentPulse().catch(() => null)])
    : [null, null];

  return (
    <>
      <ViewerSync viewer={key} />
      {/* Only an admin's chrome carries the share token; a guest's client
          payload never does. */}
      <Sidebar
        viewer={{ admin, showAdmin, preview, editing, portal }}
        counts={counts}
        agentPulse={agentPulse}
        shareToken={showAdmin ? shareToken() : ''}
      />
      <Toolbar signedIn={showAdmin || portal} />
      <Palette viewer={{ admin: showAdmin, portal }} />
      <JobToasts enabled={showAdmin || portal} />
    </>
  );
}
