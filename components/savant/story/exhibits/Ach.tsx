'use client';

import { useState } from 'react';
import Cite from '../Cite';

// Analysis of competing hypotheses: the explanations across, the evidence
// down, each cell a glyph plus a word for screen readers (colour echoes the
// glyph, never carries it). Hovering or focusing a cell lights its row and
// column. The footer counts the evidence against each explanation: in this
// method the explanation with the least inconsistent evidence survives.

type Fit = -2 | -1 | 0 | 1 | 2;
const GLYPH: Record<Fit, string> = { 2: '++', 1: '+', 0: '0', [-1]: '−', [-2]: '−−' } as Record<Fit, string>;
const WORD: Record<Fit, string> = { 2: 'strongly consistent', 1: 'consistent', 0: 'neutral', [-1]: 'inconsistent', [-2]: 'strongly inconsistent' } as Record<Fit, string>;

export default function Ach({ hypotheses, evidence, cells, reading, nums }: {
  hypotheses: { id: string; label: string }[];
  evidence: { id: string; text: string; source: string }[];
  cells: { h: string; e: string; fit: Fit }[];
  reading: string;
  nums: Record<string, number>;
}) {
  const [hot, setHot] = useState<{ h: string | null; e: string | null }>({ h: null, e: null });
  const fit = (h: string, e: string): Fit => (cells.find((c) => c.h === h && c.e === e)?.fit ?? 0) as Fit;
  const against = hypotheses.map((h) => evidence.reduce((s, e) => s + Math.max(0, -fit(h.id, e.id)), 0));
  const best = Math.min(...against);

  const letter = (i: number) => String.fromCharCode(65 + i);

  return (
    <div className="sv2-ach">
      {/* Phones: the columns carry letters and this key carries the names. */}
      <ol className="sv2-ach__hkey" aria-hidden="true">
        {hypotheses.map((h, i) => <li key={h.id}><span className="sv2-ach__tag">{letter(i)}</span>{h.label}</li>)}
      </ol>
      <div className="sv2-ach__scroll">
        <table className="sv2-ach__table" onMouseLeave={() => setHot({ h: null, e: null })}>
          <thead>
            <tr>
              <th scope="col" className="sv2-ach__corner">Evidence</th>
              {hypotheses.map((h, i) => (
                <th key={h.id} scope="col" data-hot={hot.h === h.id ? '' : undefined}>
                  <span className="sv2-ach__tag" aria-hidden="true">{letter(i)}</span>
                  <span className="sv2-ach__hlabel">{h.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {evidence.map((e) => (
              <tr key={e.id} data-hot={hot.e === e.id ? '' : undefined}>
                <th scope="row">
                  {e.text}{nums[e.source] ? <> <Cite id={e.source} n={nums[e.source]} /></> : null}
                </th>
                {hypotheses.map((h) => {
                  const f = fit(h.id, e.id);
                  return (
                    <td
                      key={h.id}
                      data-fit={f}
                      data-hot={hot.h === h.id || hot.e === e.id ? '' : undefined}
                      tabIndex={0}
                      aria-label={`${e.text}: ${WORD[f]} with ${h.label}`}
                      onMouseEnter={() => setHot({ h: h.id, e: e.id })}
                      onFocus={() => setHot({ h: h.id, e: e.id })}
                      onBlur={() => setHot({ h: null, e: null })}
                    >
                      <span aria-hidden="true">{GLYPH[f]}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Evidence against</th>
              {hypotheses.map((h, i) => (
                <td key={h.id} data-best={against[i] === best ? '' : undefined}>
                  {against[i]}{against[i] === best ? <span className="sv2-ach__survives">Survives</span> : null}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="sv2-ach__key" aria-hidden="true">
        <span data-fit="2">++</span> strongly consistent <span data-fit="1">+</span> consistent <span data-fit="0">0</span> neutral <span data-fit="-1">{'−'}</span> inconsistent <span data-fit="-2">{'−−'}</span> strongly inconsistent
      </p>
      <p className="sv2-ach__reading">{reading}</p>
    </div>
  );
}
