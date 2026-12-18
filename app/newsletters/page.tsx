import { isAdmin, isPreview } from '@/lib/auth';
import { getIssueDots, getLatestEdition, getPreprintIssue } from '@/lib/data';
import { getLatestSavantIssue } from '@/lib/data/savant-issues';
import { descriptionFor } from '@/lib/page-info';
import { standings } from '@/lib/savant/mail';
import PageTop from '@/components/PageTop';
import { ButtonLink } from '@/components/ui';
import { EditionCover, PreprintCover, SavantCover } from '@/components/newsletters/Covers';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Newsletters · Halftone', description: descriptionFor('/newsletters') };

const none = () => null;

// The three publications as covers, each opening its own home. Published
// issues only, for every viewer. Savant's cover carries what its public
// teaser does (the title) plus the shape of its judgments, never their words:
// the issue itself needs an access key.
export default async function NewslettersPage() {
  const admin = (await isAdmin()) && !(await isPreview());
  // One newsletter failing to load leaves its cover plain, not the page broken.
  const [edition, preprint, savant] = await Promise.all([
    getLatestEdition(true).catch(none), getPreprintIssue().catch(none), getLatestSavantIssue(true).catch(none),
  ]);
  const dots = preprint ? await getIssueDots(preprint.day).catch(() => []) : [];

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop
        pathname="/newsletters" label="Newsletters" viewer={{ admin, portal: admin }}
        action={admin ? <ButtonLink href="/newsletters/people" icon="envelope">People and Sending</ButtonLink> : undefined}
      />
      <div className="nl-shelf">
        <EditionCover
          headline={edition?.narrative.front[0]?.headline} day={edition?.day}
          rows={edition?.pack.markets?.rows ?? []} stories={edition?.pack.numbers.itemsRead ?? 0} front={edition?.narrative.front.length ?? 0}
        />
        <PreprintCover headline={preprint?.items[0]?.headline} day={preprint?.day} dots={dots} />
        <SavantCover headline={savant?.narrative.title} day={savant?.week_end} judgments={savant?.narrative.story ? standings(savant.narrative.story) : []} />
      </div>
    </section>
  );
}
