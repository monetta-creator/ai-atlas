import { SAVANT_STRAPLINE } from '@/lib/savant/types';

// The Savant imprint's header (Native, 2026-12-06): its script signature as
// the one brand moment (Sacramento, loaded in the /savant subtree as
// --font-savant), the strapline, and the issue line when there is one. Used
// by the issue, the guest teaser, the archive's lock plate and the record.
export default function SavantMasthead({ issueLine }: { issueLine?: string | null }) {
  return (
    <header className="sv-mast" id="masthead">
      <p className="sv-signature">Savant</p>
      <div className="sv-mast-text">
        <p className="sv-strapline">{SAVANT_STRAPLINE}</p>
        {issueLine && <p className="sv-issueline">{issueLine}</p>}
      </div>
    </header>
  );
}
