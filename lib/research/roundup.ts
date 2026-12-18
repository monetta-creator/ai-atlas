import { enforceCitations, type CitationAllowlist } from '../citations';
import type { RoundupPack, SheetNarrative } from '../types';

// The weekly research roundup retired on 2026-12-18 without ever publishing:
// it skipped every week with no human-reviewed papers. Preprint replaced it.
// The report kind and its read view stay, so this is the citation gate that
// view renders through.

function allowlistForRoundup(pack: RoundupPack): CitationAllowlist {
  const hrefs = new Set<string>();
  const tagByHref = new Map<string, string>();
  for (const p of pack.papers) {
    const href = `/research/${p.id}`;
    hrefs.add(href);
    tagByHref.set(href, p.arxiv_id ?? p.id.slice(0, 8));
    if (p.url) hrefs.add(p.url);
  }
  for (const t of pack.threads) hrefs.add(`/research/threads/${t.slug}`);
  for (const t of pack.touchRollup) if (t.href) hrefs.add(t.href);
  return { hrefs, tagByHref };
}

// Re-gate all four narrative slots against the pack (the save + render
// boundaries; generation already gates before returning). Deterministic. The
// roundup analog of lib/tearsheet/generate.ts's gateSheetNarrative.
export function gateRoundupNarrative(
  n: { reading: string | null; connections: string | null; watch: string | null; bottomLine: string | null },
  pack: RoundupPack
): SheetNarrative {
  const allow = allowlistForRoundup(pack);
  const reading = enforceCitations(n.reading, allow);
  const connections = enforceCitations(n.connections, allow);
  const watch = enforceCitations(n.watch, allow);
  const bottomLine = enforceCitations(n.bottomLine, allow);
  return {
    reading: reading.html,
    connections: connections.html,
    watch: watch.html,
    bottomLine: bottomLine.html,
    citedTags: [...new Set([...reading.cited, ...connections.cited, ...watch.cited, ...bottomLine.cited])].sort(),
    dropped: [...new Set([...reading.dropped, ...connections.dropped, ...watch.dropped, ...bottomLine.dropped])].sort(),
  };
}
