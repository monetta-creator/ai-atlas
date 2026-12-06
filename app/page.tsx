import { getPortalIdentity } from '@/lib/portal/identity';
import { getSession } from '@/lib/accounts/server';
import { getAskClientData } from '@/lib/ask/retrieve';
import { getAskTrending } from '@/lib/ask/trending';
import { easternHour, greetingFor } from '@/lib/ask/home';
import { DATASETS } from '@/lib/datasets/registry';
import AskWorkspace from '@/components/ask/AskWorkspace';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'The AI Atlas' };

// The home page IS the chat, named Atlas (2026-12-06; was the lobby, now
// frozen at /lobby until 2026-12-20). One page for everyone, depth by auth:
// admins and keyholders (a member account or an access key) chat through
// /api/ask/v2; a signed-out visitor sees the same page with a sign-in panel
// where the composer sits, plus the guest-safe "what is moving" tabs. Never a
// /login redirect (corporate networks flag that page): the panel links to it.
// ?q= seeds a first turn; the workspace fires it once and strips the param.
// /ask redirects here with its query string (next.config.ts).
export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const [identity, session, sp] = await Promise.all([getPortalIdentity(), getSession(), searchParams]);
  const mode = identity.tier === 'admin' ? 'admin' : identity.active ? 'portal' : 'locked';
  // A lapsed key (expired or revoked) lands in locked mode; the unlock panel
  // renders the renewal notice from these two fields.
  const keyState = identity.state === 'expired' || identity.state === 'revoked'
    ? { state: identity.state, expiresAt: identity.expiresAt }
    : null;
  const [validIds, trending] = await Promise.all([getAskClientData(), getAskTrending()]);
  const datasets = DATASETS.map((d) => ({ slug: d.slug, title: d.title, description: d.description }));
  const rawQ = typeof sp.q === 'string' ? sp.q : undefined;
  const initialQuestion = rawQ?.trim().slice(0, 2000) || undefined;
  const greeting = greetingFor(easternHour(new Date()), mode === 'locked' ? null : session?.name);

  return (
    <div className="ask-page">
      <AskWorkspace
        mode={mode}
        validIds={validIds}
        datasets={datasets}
        initialQuestion={initialQuestion}
        keyState={keyState}
        trending={trending}
        greeting={greeting}
      />
    </div>
  );
}
