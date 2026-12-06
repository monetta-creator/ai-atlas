import Link from 'next/link';
import PageTop from '@/components/PageTop';
import { Icon } from '@/components/ui/icons';
import { GROUP_ICON } from '@/components/shell/nav-meta';
import { getPortalIdentity } from '@/lib/portal/identity';
import { canSee, portalGroups } from '@/lib/nav';
import { pageInfoFor, descriptionFor } from '@/lib/page-info';

// The portals directory (2026-09-26; Native 2026-12-06): the page form of
// the sidebar's Library. One row per portal the viewer may see: the kit icon,
// the name, the portal's own one-line summary (lib/page-info), and its pages
// as chips, filtered to what this viewer can open. Pure over lib/nav; no DB.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Portals · The AI Atlas', description: descriptionFor('/portals') };

export default async function PortalsPage() {
  const identity = await getPortalIdentity();
  const viewer = { admin: identity.tier === 'admin', portal: identity.active };
  const groups = portalGroups().filter((g) => canSee(g.access, viewer));

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname="/portals" label="Portals" viewer={viewer} />
      <div className="pd-list">
        {groups.map((g) => {
          const info = pageInfoFor(g.href);
          const pages = g.children.filter((l) => !l.hidden && canSee(l.access, viewer));
          return (
            <article key={g.key} className="pd-card">
              <span className="pd-icon" aria-hidden="true"><Icon name={GROUP_ICON[g.key] ?? 'layers'} size={20} /></span>
              <div className="pd-body">
                <Link href={g.href} className="pd-name">{g.label}</Link>
                {info?.summary && <p className="pd-summary">{info.summary}</p>}
              {pages.length > 0 && (
                <div className="pd-pages">
                  {pages.map((l) => (
                    <Link key={l.href} href={l.href} className="pd-page" data-access={l.access}>
                      {l.label}
                    </Link>
                  ))}
                </div>
              )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
