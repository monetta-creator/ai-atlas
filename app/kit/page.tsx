import { isAdmin, isPortal } from '@/lib/auth';
import PageTop from '@/components/PageTop';
import KitView from '@/components/kit/KitView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Design kit · The AI Atlas', robots: { index: false, follow: false } };

// The design kit (Native, 2026-12-06): every token and every primitive in
// every state, rendered by the real components so it can never drift from
// them. Public (a reviewer can open it) but unlisted; the admin sidebar links
// it. The reference for building a new screen: docs/design-system.md.
export default async function KitPage() {
  const [admin, portal] = await Promise.all([isAdmin(), isPortal()]);
  return (
    <section className="wrap">
      <PageTop pathname="/kit" label="Design kit" viewer={{ admin, portal }} info={null} />
      <KitView />
    </section>
  );
}
