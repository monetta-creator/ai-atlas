import { NameMark } from '@/components/newsletters/Pictures';
import { SAVANT_STRAPLINE } from '@/lib/savant/types';

// The Savant imprint's header: its name in the publications' lettering and its
// own red, the strapline, and the issue line when there is one. Used
// by the issue, the guest teaser, the archive's lock plate and the record.
export default function SavantMasthead({ issueLine }: { issueLine?: string | null }) {
  return (
    <header className="sv-mast" id="masthead">
      <p className="sv-signature"><NameMark name="savant" /><span className="nl-sr">Savant</span></p>
      <div className="sv-mast-text">
        <p className="sv-strapline">{SAVANT_STRAPLINE}</p>
        {issueLine && <p className="sv-issueline">{issueLine}</p>}
      </div>
    </header>
  );
}
