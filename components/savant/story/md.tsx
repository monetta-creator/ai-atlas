import Link from 'next/link';
import { isValidElement, type ReactNode } from 'react';
import Cite from './Cite';

// A tiny, safe markdown-to-React renderer for the story's md fields
// (lib/savant/story-types.ts): paragraphs, "- " lists, **bold**, *italic*,
// [text](href) links (internal Atlas paths through next/link, external
// http(s) urls in a new tab) and [^d3] citations as footnote buttons. No
// HTML is ever injected: model text only ever becomes React text nodes.

export type Nums = Record<string, number>;

const INLINE = /(\*\*[^*\n]+\*\*)|(\*[^*\s][^*\n]*\*)|(\[\^d\d{1,3}\])|(\[[^\]\n]+\]\([^)\s]+\))/g;

// A link renders only when it is a safe shape AND (when the caller passes
// one) on the issue's allow-list: the story's own sources plus the pack's
// citation allow-list. Anything else keeps its label as plain text.
export type Allow = ReadonlySet<string> | undefined;

function safeHref(href: string, allow: Allow): { href: string; internal: boolean } | null {
  const internal = href.startsWith('/') && !href.startsWith('//');
  if (!internal && !/^https?:\/\//i.test(href)) return null;
  if (allow && !allow.has(href) && !allow.has(href.replace(/[?#].*$/, ''))) return null;
  return { href, internal };
}

// A footnote run never breaks from the word before it or the punctuation
// after it: the last word, the cites and the closing mark share one
// unbreakable span, so a period never starts a line.
function keepCitesTogether(nodes: ReactNode[], key: string): ReactNode[] {
  const isCite = (n: ReactNode) => isValidElement(n) && n.type === Cite;
  const res: ReactNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (!isCite(nodes[i])) { res.push(nodes[i]); continue; }
    const group: ReactNode[] = [];
    const prev = res[res.length - 1];
    if (typeof prev === 'string') {
      const m = prev.match(/(\S{1,30}\s*)$/);
      if (m) { res[res.length - 1] = prev.slice(0, prev.length - m[0].length); group.push(m[0]); }
    }
    let j = i;
    while (j < nodes.length && (isCite(nodes[j]) || (typeof nodes[j] === 'string' && /^\s*$/.test(nodes[j] as string) && isCite(nodes[j + 1])))) { group.push(nodes[j]); j++; }
    const next = nodes[j];
    let rest: string | null = null;
    if (typeof next === 'string') {
      const m = next.match(/^[.,;:!?)\]"'\u201D\u2019]+/);
      if (m) { group.push(m[0]); rest = next.slice(m[0].length); }
    }
    res.push(<span key={`${key}-nb${i}`} className="sv2-nobr">{group}</span>);
    if (rest !== null) { res.push(rest); j++; }
    i = j - 1;
  }
  return res;
}

export function mdInline(raw: string, nums: Nums, key = 'i', allow?: Allow): ReactNode[] {
  // A stray JSON escape (\" or \') in model text is never meant literally.
  const text = raw.replace(/\\(["'])/g, '$1');
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const tok = m[0];
    const kk = `${key}-${k++}`;
    if (m[1]) out.push(<strong key={kk}>{tok.slice(2, -2)}</strong>);
    else if (m[2]) out.push(<em key={kk}>{tok.slice(1, -1)}</em>);
    else if (m[3]) {
      const id = tok.slice(2, -1);
      const n = nums[id];
      if (n) out.push(<Cite key={kk} id={id} n={n} />);
    } else if (m[4]) {
      const close = tok.indexOf('](');
      const label = tok.slice(1, close);
      const link = safeHref(tok.slice(close + 2, -1), allow);
      if (!link) out.push(label);
      else if (link.internal) out.push(<Link key={kk} href={link.href} className="sv2-link">{label}</Link>);
      else out.push(<a key={kk} href={link.href} target="_blank" rel="noopener noreferrer" className="sv2-link">{label}</a>);
    }
    last = at + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  // Tidy the space a removed (unknown) citation leaves before punctuation.
  const tidy = out.map((n) => (typeof n === 'string' ? n.replace(/\s+([.,;:])/g, '$1') : n));
  return keepCitesTogether(tidy, key);
}

// Block-level: blank lines separate paragraphs; a run of "- " lines is a list.
export function Md({ md, nums, className, allow }: { md: string; nums: Nums; className?: string; allow?: Allow }) {
  const blocks = md.replace(/\r/g, '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          return <ul key={i}>{lines.map((l, j) => <li key={j}>{mdInline(l.replace(/^\s*[-*]\s+/, ''), nums, `${i}-${j}`, allow)}</li>)}</ul>;
        }
        return <p key={i}>{mdInline(lines.join(' '), nums, String(i), allow)}</p>;
      })}
    </div>
  );
}

// The plain text of an md string (for accessible summaries and quotes).
export function mdPlain(md: string): string {
  return md.replace(/\[\^d\d{1,3}\]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*?([^*]+)\*\*?/g, '$1').replace(/\s+([.,;:])/g, '$1').trim();
}
