import Link from 'next/link';
import { isAdmin, isPreview } from '@/lib/auth';
import { getBridges, getAsOf } from '@/lib/data';
import { getEditContext } from '@/lib/content';
import { DOMAIN_LABEL } from '@/lib/format';
import Editable from '@/components/Editable';
import PageTop from '@/components/PageTop';
import ShareNotice from '@/components/ShareNotice';
import { Badge, ButtonLink, Icon, Meter } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function BridgesPage() {
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;
  const { editing, txt } = await getEditContext();
  const [bridges, asOf] = await Promise.all([getBridges(personal), getAsOf()]);

  return (
    <section className="wrap rec-doc">
      <PageTop
        pathname="/bridges"
        label="Bridges"
        viewer={{ admin: personal, portal: personal }}
        title={
          <Editable
            as="h1"
            k="bridges.title"
            value={txt('bridges.title', 'Bridge-claims: the spine')}
            editing={editing}
          />
        }
        action={
          personal && (
            <ButtonLink href="/bridge/new" variant="primary" icon="plus">Add Bridge-Claim</ButtonLink>
          )
        }
      />

      {!personal && <ShareNotice asOf={asOf} />}

      <p className="rec-lede rec-lede--page">
        Each bridge-claim joins two domains: if the first holds, the second should follow. They are tested and evidenced
        like any claim, and the claims beneath feed them.
      </p>

      <div className="rec-bridgecards">
        {bridges.map(({ bridge, fedBy }) => (
          <article key={bridge.id} className="rec-bridgecard">
            <header className="rec-bridgecard__head">
              <span className="rec-kicker"><Icon name="bridge" size={14} /><span className="mono">{bridge.code}</span></span>
              <span className="rec-domains">
                {DOMAIN_LABEL[bridge.domain_from]}<Icon name="arrowR" size={14} />{DOMAIN_LABEL[bridge.domain_to]}
              </span>
              {bridge.reflexive && <Badge tone="accent" icon="retry">Reflexive</Badge>}
              {personal && <span className="rec-bridgecard__conf"><Meter label={bridge.confidence_label} /></span>}
            </header>
            <Link href={`/bridge/${bridge.code}`} className="rec-bridgecard__statement">{bridge.statement}</Link>
            {fedBy.length > 0 && (
              <p className="rec-bridgecard__fed">
                <span className="rec-bridgecard__fedlabel">Fed by</span>
                {fedBy.map((f, i) => (
                  <Link key={i} href={`/claim/${encodeURIComponent(f.claim_code)}`} className="rec-fedchip" title={f.relation === 'supports' ? 'Supports' : f.relation === 'contradicts' ? 'Contradicts' : f.relation}>
                    <Icon name={f.relation === 'supports' ? 'plusC' : f.relation === 'contradicts' ? 'minusC' : 'equalC'} size={12} className={f.relation === 'supports' ? 'is-supports' : f.relation === 'contradicts' ? 'is-contradicts' : 'is-neutral'} />
                    <span className="mono">{f.claim_code}</span>
                  </Link>
                ))}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
