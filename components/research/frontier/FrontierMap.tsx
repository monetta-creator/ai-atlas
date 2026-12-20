'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import { Badge, Button, ButtonLink, Chip, IconButton, Segmented, Select } from '@/components/ui';
import type { FrontierPaper, Leader, ResearchQuestion } from '@/lib/data';
import {
  BANDS, FLAG_BRIEF, FLAG_FRONTIER, SCORE_BARS, STRONG_SCORE, clampView, dayAt, dayIndex, leanText, panView, stateQuery, tally, tickDays, topPct, viewEnding, weekDots, zoomView,
  type FrontierLine, type Ladder, type Lens, type MapState, type MethodStats, type ScoreBar, type View, type WireDot,
} from '@/lib/research/frontier/core';
import type { Trend } from '@/lib/research/preprint/questions-core';
import { index, levelFor, nearest, paint, paintStrip, pxPerDay, readPalette, type Hit, type QuestionDot } from './draw';
import FrontierMethod from './FrontierMethod';

export interface TopicInfo { slug: string; label: string; about: string; recent: number; trend: Trend; points: string[] }
export interface FrontierMapProps {
  first: string; total: number; issueDays: number[]; topics: TopicInfo[]; dots: WireDot[]; questions: ResearchQuestion[];
  initial: MapState; moved: FrontierLine[]; leaders: Leader[]; stats: MethodStats; standing: Record<string, Ladder>;
}

const TREND: Record<Trend, string> = { up: 'picking up', down: 'cooling', steady: '' };
const SEEN_KEY = 'frontier:seen';
const NONE: WireDot[] = [];
const pct = (v: number) => `${Math.round(v * 100)}%`;
const ask = (text: string) => `/?q=${encodeURIComponent(text)}`;

function fmt(first: string, i: number, long = false): string {
  return new Date(`${dayAt(first, i)}T00:00:00Z`).toLocaleDateString('en-US', long ? { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// " · top 7% in Models": where a dot's score stands inside its own topic, so
// a 75 does not read as weak in a topic where few papers reach it.
function standIn(p: FrontierMapProps, d: WireDot, short = false): string {
  const t = p.topics[d[3]];
  const top = t ? topPct(p.standing[t.slug], d[2]) : null;
  return top === null || !t ? '' : ` · top ${top}% ${short ? 'of its topic' : `in ${t.label}`}`;
}

// Which dots stay bright when a filter is on; null = all of them.
function emphFor(mode: 'all' | 'frontier' | 'new', seenIndex: number | null): ((d: WireDot) => boolean) | null {
  if (mode === 'frontier') return (d) => (d[4] & FLAG_FRONTIER) > 0;
  if (mode === 'new' && seenIndex !== null) return (d) => d[1] > seenIndex;
  return null;
}

// The day this browser last had the map open, kept in localStorage.
const subscribeSeen = (fn: () => void) => { window.addEventListener('storage', fn); return () => window.removeEventListener('storage', fn); };
const readSeen = () => { try { return window.localStorage.getItem(SEEN_KEY); } catch { return null; } };

function initialView(p: FrontierMapProps): View {
  const { from, to, day } = p.initial;
  if (from && to) return clampView({ from: dayIndex(p.first, from), to: dayIndex(p.first, to) + 1 }, p.total);
  if (day) return viewEnding(dayIndex(p.first, day), 28, p.total);
  return viewEnding(p.total - 1, 28, p.total);
}

// The map of the research frontier: a lane per topic (or per open question),
// time left to right, one dot per paper. Drag to move through time, pinch or
// use the buttons to zoom, choose a dot to read it.
export default function FrontierMap(p: FrontierMapProps) {
  const [width, setWidth] = useState(0);
  const [phone, setPhone] = useState(false);
  const [view, setView] = useState<View>(() => initialView(p));
  const [lens, setLens] = useState<Lens>(p.initial.by);
  const [min, setMin] = useState<ScoreBar>(p.initial.min);
  const [topic, setTopic] = useState<string | null>(p.initial.topic);
  const [question, setQuestion] = useState<string | null>(p.initial.question);
  const [paper, setPaper] = useState<string | null>(p.initial.paper);
  const [mode, setMode] = useState<'all' | 'frontier' | 'new'>('all');
  const [bars, setBars] = useState<Record<number, WireDot[]>>({ [STRONG_SCORE]: p.dots });
  const [lined, setLined] = useState<number[]>([]);
  const [details, setDetails] = useState<Record<string, FrontierPaper | null>>({});
  const [hover, setHover] = useState<Hit | null>(null);
  const [playing, setPlaying] = useState(false);
  const [theme, setTheme] = useState(0);
  const seen = useSyncExternalStore(subscribeSeen, readSeen, () => null);

  const rootRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stripRef = useRef<HTMLCanvasElement>(null);
  const hitsRef = useRef<Hit[]>([]);
  const dragRef = useRef<{ x: number; view: View; moved: boolean } | null>(null);
  const started = useRef(false);

  const dots = useMemo(() => bars[min] ?? bars[STRONG_SCORE] ?? NONE, [bars, min]);
  const order = useMemo(() => {
    const n = p.topics.map(() => 0);
    for (const d of dots) n[d[3]] += 1;
    return p.topics.map((_, i) => i).sort((a, b) => n[b] - n[a] || a - b);
  }, [dots, p.topics]);
  const laneOf = useMemo(() => { const out = p.topics.map(() => -1); order.forEach((t, row) => { out[t] = row; }); return out; }, [order, p.topics]);
  const cells = useMemo(() => index(dots, laneOf), [dots, laneOf]);
  const weeks = useMemo(() => weekDots(dots), [dots]);
  const weekMax = useMemo(() => Math.max(1, ...weeks.map((w) => w.n)), [weeks]);
  const perDay = useMemo(() => { const out: number[] = Array.from({ length: p.total }, () => 0); for (const d of dots) if (d[1] >= 0 && d[1] < p.total) out[d[1]] += 1; return out; }, [dots, p.total]);
  const questionLanes = useMemo<QuestionDot[][]>(() => p.questions.map((x) => x.papers.flatMap((q) => (q.published_at ? [{ id: q.id, day: dayIndex(p.first, q.published_at), side: q.side, line: q.headline }] : []))), [p.questions, p.first]);

  const seenIndex = seen ? dayIndex(p.first, seen.slice(0, 10)) : null;
  const fresh = useMemo(() => (seenIndex === null ? 0 : dots.filter((d) => d[1] > seenIndex).length), [dots, seenIndex]);
  const level = width ? levelFor(width, view) : 'mid';
  const ppd = width ? pxPerDay(width, view) : 1;
  // Close in, a lane is taller: dots above, the day's strongest paper written below.
  const written = lens === 'topics' && level === 'near' && ppd >= 84;
  const laneH = lens === 'questions' ? (phone ? 60 : 70) : written ? 80 : level === 'near' ? 56 : phone ? 34 : 40;
  const dotH = written ? 48 : laneH;
  const rows = lens === 'questions' ? p.questions.length : p.topics.length;
  const height = rows * laneH;
  const detail = paper ? details[paper] : undefined;
  const links = useMemo(() => (detail ? [...detail.earlier, ...detail.later].map((n) => ({ id: n.id, day: dayIndex(p.first, n.day), topic: p.topics.findIndex((t) => t.slug === n.topic) })) : []), [detail, p.first, p.topics]);

  const inView = useMemo(() => {
    const out = p.topics.map(() => 0);
    const a = Math.floor(view.from);
    const b = Math.ceil(view.to);
    for (const d of dots) if (d[1] >= a && d[1] < b) out[d[3]] += 1;
    return out;
  }, [dots, view, p.topics]);

  // ---- size, theme, wheel ----
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { setWidth(Math.round(e.contentRect.width)); setPhone(window.innerWidth <= 760); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const bump = () => setTheme((t) => t + 1);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', bump);
    return () => { mo.disconnect(); mq.removeEventListener('change', bump); };
  }, []);
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    // A pinch (the browser reports it as ctrl+wheel) zooms about the pointer;
    // a sideways swipe moves through time; a plain scroll is left to the page.
    const onWheel = (e: WheelEvent) => {
      const box = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const at = (e.clientX - box.left) / box.width;
        setView((v) => zoomView(v, Math.exp(e.deltaY * 0.012), at, p.total));
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        setView((v) => panView(v, (e.deltaX / box.width) * (v.to - v.from), p.total));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [p.total]);

  // ---- data ----
  useEffect(() => {
    if (lined.includes(min)) return;
    let live = true;
    fetch(`/api/research/frontier?min=${min}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { dots?: WireDot[] } | null) => {
        if (!live || !j?.dots) return;
        setBars((b) => ({ ...b, [min]: j.dots as WireDot[] }));
        setLined((l) => [...l, min]);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [min, lined]);

  const load = useCallback((id: string) => {
    fetch(`/api/research/frontier/paper?id=${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: FrontierPaper | null) => setDetails((d) => (id in d ? d : { ...d, [id]: j })))
      .catch(() => setDetails((d) => (id in d ? d : { ...d, [id]: null })));
  }, []);
  useEffect(() => { if (paper && !(paper in details)) load(paper); }, [paper, details, load]);

  // Remember this visit, once the reader has been here a little while.
  useEffect(() => {
    const t = window.setTimeout(() => { try { window.localStorage.setItem(SEEN_KEY, dayAt(p.first, p.total - 1)); } catch { /* private mode */ } }, 20_000);
    return () => window.clearTimeout(t);
  }, [p.first, p.total]);

  // The address follows the map, so any view can be shared.
  useEffect(() => {
    if (!started.current) { started.current = true; return; }
    const t = window.setTimeout(() => {
      const query = stateQuery({ by: lens, min, topic, question, paper, from: dayAt(p.first, Math.floor(view.from)), to: dayAt(p.first, Math.ceil(view.to) - 1) });
      window.history.replaceState(null, '', `${window.location.pathname}${query}`);
    }, 250);
    return () => window.clearTimeout(t);
  }, [lens, min, topic, question, paper, view, p.first]);

  // Replay: the window walks from the first day to the last.
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setView((v) => {
        const next = panView(v, 3.5, p.total);
        if (next.from === v.from) window.setTimeout(() => setPlaying(false), 0);
        return next;
      });
    }, 420);
    return () => window.clearInterval(t);
  }, [playing, p.total]);

  // ---- paint ----
  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root || !width) return;
    hitsRef.current = paint(canvas, {
      w: width, laneH, dotH, view, lens, laneOf, cells, weeks, weekMax, questions: questionLanes, emph: emphFor(mode, seenIndex),
      selected: paper, hover: hover?.id ?? null, links, palette: readPalette(root),
    }, height);
  }, [width, laneH, dotH, height, view, lens, laneOf, cells, weeks, weekMax, questionLanes, mode, seenIndex, paper, hover, links, theme]);
  useEffect(() => {
    const canvas = stripRef.current;
    const root = rootRef.current;
    if (!canvas || !root || !width) return;
    paintStrip(canvas, width, 44, p.total, perDay, p.issueDays, readPalette(root));
  }, [width, perDay, p.total, p.issueDays, theme]);

  // ---- moves ----
  const show = useCallback((dayIdx: number) => {
    setView((v) => (dayIdx >= v.from && dayIdx < v.to ? v : clampView({ from: dayIdx + 0.5 - (v.to - v.from) / 2, to: dayIdx + 0.5 + (v.to - v.from) / 2 }, p.total)));
  }, [p.total]);
  const choose = useCallback((id: string | null, dayIdx?: number) => {
    setPaper(id);
    if (id && dayIdx !== undefined) show(dayIdx);
    if (id && window.innerWidth <= 960) window.setTimeout(() => document.getElementById('fr-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }, [show]);
  const span = (days: number) => { setPlaying(false); setView((v) => viewEnding(Math.min(p.total - 1, Math.ceil(v.to) - 1), days, p.total)); };
  const zoom = (factor: number) => setView((v) => zoomView(v, factor, 0.5, p.total));

  const at = (e: PointerEvent<HTMLDivElement>) => { const box = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top }; };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = { x: e.clientX, view, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 4) drag.moved = true;
      if (drag.moved) { setPlaying(false); setHover(null); setView(panView(drag.view, -dx / ppd, p.total)); }
      return;
    }
    const { x, y } = at(e);
    const hit = nearest(hitsRef.current, x, y);
    setHover((h) => (h?.id === hit?.id ? h : hit));
    if (hit?.kind === 'paper' && !hit.dot?.[5] && !(hit.id in details)) load(hit.id);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved) return;
    const { x, y } = at(e);
    const hit = nearest(hitsRef.current, x, y, e.pointerType === 'mouse' ? 16 : 26);
    if (!hit) { setPaper(null); return; }
    if (hit.kind === 'week' && hit.week) {
      setTopic(p.topics[hit.week.topic]?.slug ?? null);
      setView(clampView({ from: hit.week.week * 7 - 10.5, to: hit.week.week * 7 + 17.5 }, p.total));
      return;
    }
    choose(hit.id);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = (view.to - view.from) * 0.2;
    if (e.key === 'ArrowLeft') setView((v) => panView(v, -step, p.total));
    else if (e.key === 'ArrowRight') setView((v) => panView(v, step, p.total));
    else if (e.key === '+' || e.key === '=') zoom(0.6);
    else if (e.key === '-' || e.key === '_') zoom(1 / 0.6);
    else if (e.key === '0') setView({ from: 0, to: p.total });
    else if (e.key === 'Escape') setPaper(null);
    else return;
    e.preventDefault();
  };
  const onStrip = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    const day = ((e.clientX - box.left) / box.width) * p.total;
    setPlaying(false);
    setView((v) => clampView({ from: day - (v.to - v.from) / 2, to: day + (v.to - v.from) / 2 }, p.total));
  };

  // ---- what is written on the map ----
  const ticks = width ? tickDays(view, ppd) : [];
  const tip = hover;
  const tipLine = tip?.kind === 'paper' ? (tip.dot?.[5] || details[tip.id]?.line || details[tip.id]?.title || '') : '';
  // Close in, the strongest paper of each day is written under its dots.
  const labels: { key: string; left: number; top: number; text: string; id: string }[] = [];
  if (written) {
    for (let lane = 0; lane < p.topics.length; lane += 1) {
      for (let day = Math.floor(view.from); day < Math.ceil(view.to); day += 1) {
        const top = cells.get(`${lane}:${day}`)?.[0];
        if (top?.[5]) labels.push({ key: `${lane}:${day}`, left: (day - view.from) * ppd + 5, top: lane * laneH + dotH + 1, text: top[5], id: top[0] });
      }
    }
  }
  const listed = useMemo(() => {
    if (lens !== 'topics') return [];
    const a = Math.floor(view.from);
    const b = Math.ceil(view.to);
    const want = topic ? p.topics.findIndex((t) => t.slug === topic) : -1;
    const emph = emphFor(mode, seenIndex);
    return dots.filter((d) => d[1] >= a && d[1] < b && d[5] && (want < 0 || d[3] === want) && (!emph || emph(d)))
      .sort((x, y) => (y[4] & FLAG_FRONTIER) - (x[4] & FLAG_FRONTIER) || y[2] - x[2]).slice(0, 40);
  }, [lens, view, topic, dots, mode, seenIndex, p.topics]);
  const shown = lens === 'topics' ? inView.reduce((a, b) => a + b, 0) : questionLanes.flat().length;
  const sel = topic ? p.topics.find((t) => t.slug === topic) ?? null : null;
  const selQ = question ? p.questions.find((x) => x.id === question) ?? null : null;
  const latestIssue = p.issueDays[p.issueDays.length - 1];

  return (
    <div className="fr" ref={rootRef} data-lens={lens}>
      <div className="fr-bar">
        <Segmented label="Arrange the map by" value={lens} onChange={(v) => { setLens(v); setHover(null); }} items={[{ value: 'topics', label: 'Topics' }, { value: 'questions', label: 'Questions' }]} />
        {lens === 'topics' && (
          <Select aria-label="Lowest score shown" value={min} onChange={(e) => setMin(Number(e.target.value) as ScoreBar)} className="fr-bar__min">
            {SCORE_BARS.map((b) => <option key={b} value={b}>{b === STRONG_SCORE ? 'Strong papers (75 and up)' : b === 70 ? 'Brief candidates (70 and up)' : 'Every listed paper (55 and up)'}</option>)}
          </Select>
        )}
        <span className="fr-bar__zoom">
          <IconButton icon="minus" label="Zoom Out" onClick={() => zoom(1 / 0.6)} />
          <IconButton icon="plus" label="Zoom In" onClick={() => zoom(0.6)} />
          <Button size="sm" onClick={() => span(7)}>Week</Button>
          <Button size="sm" onClick={() => span(28)}>Month</Button>
          <Button size="sm" onClick={() => { setPlaying(false); setView({ from: 0, to: p.total }); }}>All</Button>
        </span>
        <span className="fr-bar__end"><FrontierMethod stats={p.stats} /></span>
      </div>
      <div className="fr-chips">
        {lens === 'topics' && <Chip pressed={mode === 'frontier'} onClick={() => setMode((m) => (m === 'frontier' ? 'all' : 'frontier'))}>Frontier Only</Chip>}
        {lens === 'topics' && fresh > 0 && <Chip pressed={mode === 'new'} count={fresh} onClick={() => setMode((m) => (m === 'new' ? 'all' : 'new'))}>New Since Your Last Visit</Chip>}
        {latestIssue !== undefined && <Chip onClick={() => { setPlaying(false); setMode('all'); setView(viewEnding(latestIssue, 14, p.total)); }}>Latest Brief</Chip>}
        <Chip pressed={playing} onClick={() => { if (!playing) setView((v) => viewEnding(Math.min(27, p.total - 1), Math.min(28, Math.round(v.to - v.from)), p.total)); setPlaying((x) => !x); }}>{playing ? 'Stop Replay' : 'Replay From the Start'}</Chip>
      </div>

      <div className="fr-main">
        <div className="fr-map">
          <div className="fr-lanes" style={{ '--fr-lane-h': `${laneH}px` } as React.CSSProperties}>
            {lens === 'topics' ? order.map((t) => {
              const info = p.topics[t];
              return (
                <div key={info.slug} className="fr-lane" data-on={topic === info.slug ? '' : undefined}>
                  <button type="button" className="fr-lane__name" aria-pressed={topic === info.slug} onClick={() => { setTopic((x) => (x === info.slug ? null : info.slug)); setPaper(null); }}>{info.label}</button>
                  <span />
                  <span className="fr-lane__count" data-trend={info.trend}>{inView[t]}{TREND[info.trend] && <small>{TREND[info.trend]}</small>}</span>
                </div>
              );
            }) : p.questions.map((x) => {
              const n = tally(x.papers);
              return (
                <div key={x.id} className="fr-lane fr-lane--q" data-on={question === x.id ? '' : undefined}>
                  <button type="button" className="fr-lane__name" aria-pressed={question === x.id} onClick={() => { setQuestion((q) => (q === x.id ? null : x.id)); setPaper(null); }}>{x.question}</button>
                  <span />
                  <span className="fr-lane__count"><b data-side="a">{n.a}</b><b data-side="b">{n.b}</b></span>
                </div>
              );
            })}
            <div
              ref={plotRef} className="fr-plot" tabIndex={0} role="group" style={{ cursor: tip ? 'pointer' : undefined }}
              aria-label={`The map from ${fmt(p.first, Math.floor(view.from))} to ${fmt(p.first, Math.ceil(view.to) - 1)}: ${shown} papers. Arrow keys move through time, plus and minus zoom, zero shows everything. The papers are listed below the map.`}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { dragRef.current = null; }} onPointerLeave={() => setHover(null)}
              onDoubleClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setView((v) => zoomView(v, 0.5, (e.clientX - box.left) / box.width, p.total)); }}
              onKeyDown={onKey}
            >
              <canvas ref={canvasRef} style={{ height }} />
              {labels.map((l) => <span key={l.key} className="fr-label" style={{ left: l.left, top: l.top, width: ppd - 10 }} data-on={l.id === paper ? '' : undefined}>{l.text}</span>)}
              {tip && (
                <div className="fr-tip" role="status" style={{ left: tip.x, top: tip.y - tip.r - 8 }} data-edge={tip.x > width * 0.66 ? 'right' : tip.x < width * 0.22 ? 'left' : undefined} data-below={tip.y < 96 ? '' : undefined}>
                  {tip.kind === 'week' && tip.week ? (
                    <><b>{p.topics[tip.week.topic]?.label}, week of {fmt(p.first, tip.week.week * 7)}</b><span>{tip.week.n} papers{tip.week.brief ? `, ${tip.week.brief} in a brief` : ''}{tip.week.frontier ? `, ${tip.week.frontier} at the frontier` : ''}. Choose it to zoom in.</span></>
                  ) : (
                    <><b>{tipLine || 'Choose it to read this paper'}</b><span>{fmt(p.first, tip.day)}{tip.dot && tip.dot[2] > 0 ? ` · score ${tip.dot[2]}${standIn(p, tip.dot)}` : ''}{tip.dot && (tip.dot[4] & FLAG_FRONTIER) ? ' · at the frontier' : ''}{tip.dot && (tip.dot[4] & FLAG_BRIEF) ? ' · in a brief' : ''}</span></>
                  )}
                </div>
              )}
            </div>
            <div className="fr-axis" aria-hidden="true">
              <span />
              <div>{ticks.map((d) => <span key={d} style={{ left: `${((d + 0.5 - view.from) / (view.to - view.from)) * 100}%` }}>{fmt(p.first, d)}</span>)}</div>
              <span />
            </div>
          </div>

          <div className="fr-strip">
            <span className="fr-strip__label">{fmt(p.first, 0)}</span>
            <div className="fr-strip__track" onPointerDown={onStrip} onPointerMove={onStrip} title="The whole record. Drag to move the map.">
              <canvas ref={stripRef} style={{ height: 44 }} />
              <i style={{ left: `${(view.from / p.total) * 100}%`, width: `${((view.to - view.from) / p.total) * 100}%` }} />
            </div>
            <span className="fr-strip__label">{fmt(p.first, p.total - 1)}</span>
          </div>

          <Legend lens={lens} level={level} min={min} />

          {listed.length > 0 && (
            <details className="fr-list">
              <summary className="disclosure">List the papers in view{sel ? ` in ${sel.label}` : ''} ({listed.length === 40 ? 'top 40' : listed.length})</summary>
              <ul>
                {listed.map((d) => (
                  <li key={d[0]}>
                    <button type="button" onClick={() => choose(d[0], d[1])}>{d[5]}</button>
                    <span>{p.topics[d[3]]?.label} · {fmt(p.first, d[1])} · score {d[2]}{standIn(p, d, true)}{d[4] & FLAG_FRONTIER ? ' · at the frontier' : ''}{d[4] & FLAG_BRIEF ? ' · in a brief' : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <aside className="fr-panel" id="fr-panel" aria-live="polite">
          {paper ? (
            <PaperCard key={paper} id={paper} detail={detail} first={p.first} topics={p.topics} standing={p.standing} onClose={() => setPaper(null)} onChoose={(id, day) => choose(id, dayIndex(p.first, day))} onQuestion={(id) => { setLens('questions'); setQuestion(id); }} />
          ) : lens === 'questions' && selQ ? (
            <QuestionCard x={selQ} onChoose={(id, day) => choose(id, day ? dayIndex(p.first, day) : undefined)} />
          ) : lens === 'topics' && sel ? (
            <TopicCard t={sel} count={inView[p.topics.indexOf(sel)]} leaders={p.leaders.filter((l) => l.topic === sel.slug)} onChoose={(id, day) => choose(id, dayIndex(p.first, day))} />
          ) : (
            <HomeCard moved={p.moved} leaders={p.leaders} topics={p.topics} onChoose={(id, day) => choose(id, dayIndex(p.first, day))} onTopic={(slug) => { setLens('topics'); setTopic(slug); }} onQuestion={(id) => { setLens('questions'); setQuestion(id); }} />
          )}
        </aside>
      </div>
    </div>
  );
}

function Legend({ lens, level, min }: { lens: Lens; level: string; min: number }) {
  if (lens === 'questions') {
    return <p className="fr-legend"><span><i data-side="a" />Supports the first answer (above the line)</span><span><i data-side="b" />Supports the second (below)</span><span><i data-side="mid" />It depends (on the line)</span></p>;
  }
  return (
    <p className="fr-legend">
      {level === 'far' ? (
        <span className="fr-legend__scale" aria-hidden="true">{BANDS.map((s, b) => <i key={s} data-band={b} />)}</span>
      ) : (
        <span className="fr-legend__steps">{BANDS.map((s, b) => <span key={s} data-off={s < min ? '' : undefined}><i data-band={b} />{s}{b === BANDS.length - 1 ? '+' : ''}</span>)}</span>
      )}
      <span>{level === 'far' ? 'A dot is a topic’s week: bigger means more papers, darker a higher average score' : 'A dot is a paper: bigger and darker scored higher, out of 100'}</span>
      <span><i data-mark="brief" />In a daily brief</span>
      <span><i data-mark="ring" />At the frontier of its topic</span>
    </p>
  );
}

function AskBox({ scope, chips }: { scope: string; chips: string[] }) {
  return (
    <div className="fr-ask">
      <form action="/" onSubmit={(e) => { const f = e.currentTarget; const input = f.elements.namedItem('q') as HTMLInputElement; const typed = (f.elements.namedItem('ask') as HTMLInputElement).value.trim(); if (!typed) { e.preventDefault(); return; } input.value = `${scope} ${typed}`; }}>
        <input type="hidden" name="q" />
        <input className="input" name="ask" placeholder="Ask about this" aria-label="Ask a question about what is selected" autoComplete="off" />
        <Button type="submit" variant="primary">Ask</Button>
      </form>
      <div className="fr-ask__chips">{chips.map((c) => <Link key={c} href={ask(`${scope} ${c}`)} className="chip" prefetch={false}>{c}</Link>)}</div>
    </div>
  );
}

function Near({ title, papers, onChoose }: { title: string; papers: { id: string; line: string; day: string }[]; onChoose: (id: string, day: string) => void }) {
  if (!papers.length) return null;
  return (
    <div className="fr-near">
      <h4>{title}</h4>
      <ul>{papers.map((n) => <li key={n.id}><button type="button" onClick={() => onChoose(n.id, n.day)}>{n.line}</button><span>{new Date(`${n.day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span></li>)}</ul>
    </div>
  );
}

function PaperCard({ id, detail, first, topics, standing, onClose, onChoose, onQuestion }: {
  id: string; detail: FrontierPaper | null | undefined; first: string; topics: TopicInfo[]; standing: Record<string, Ladder>; onClose: () => void; onChoose: (id: string, day: string) => void; onQuestion: (id: string) => void;
}) {
  if (detail === undefined) return <div className="fr-card" aria-busy="true"><p className="fr-card__meta">Opening the paper</p></div>;
  if (detail === null) return <div className="fr-card"><p>This paper is not in the library any more.</p><Button size="sm" onClick={onClose}>Close</Button></div>;
  const d = detail;
  const topic = topics.find((t) => t.slug === d.topic);
  const top = d.topic ? topPct(standing[d.topic], d.score) : null;
  const scope = `About the AI research paper "${d.title}"${d.arxiv_id ? ` (arXiv ${d.arxiv_id})` : ''}:`;
  return (
    <div className="fr-card">
      <div className="fr-card__top">
        <p className="fr-card__meta">{[topic?.label, d.day ? fmt(first, dayIndex(first, d.day), true) : null, d.score !== null ? `score ${d.score}` : null].filter(Boolean).join(' · ')}</p>
        <IconButton icon="x" label="Close" size="sm" onClick={onClose} />
      </div>
      {(d.frontier || d.issue_day) && <p className="fr-card__badges">{d.frontier && <Badge tone="accent">At the frontier</Badge>}{d.issue_day && <Badge>In the brief</Badge>}</p>}
      <h3>{d.headline ?? d.line ?? d.title}</h3>
      {d.takeaway ? (
        <>
          <p className="fr-card__lead">{d.takeaway}</p>
          <p><b>Why it matters</b> {d.why}</p>
          <p><b>Yes, but</b> {d.but}</p>
        </>
      ) : d.line && d.headline === null ? <p className="fr-card__title">{d.title}</p> : null}
      {top !== null && (
        <p className="fr-card__stand">
          In the top {top}% of {topic ? `${topic.label.toLowerCase()} papers` : 'papers on its topic'} by score
          {d.novelty_pct !== null ? `, and less like earlier work than ${pct(d.novelty_pct)} of the papers from its week.` : '. How new it is has not been measured yet.'}
        </p>
      )}
      {d.questions.map((x) => (
        <p key={x.id} className="fr-card__q">
          <b>{x.side === 'between' ? 'Sits between the answers to' : 'Takes a side on'}</b>{' '}
          <button type="button" onClick={() => onQuestion(x.id)}>{x.question}</button>{' '}
          {x.side !== 'between' && <>It supports &ldquo;{x.side === 'a' ? x.side_a : x.side_b}&rdquo;. </>}{x.why}
        </p>
      ))}
      <p className="fr-card__go">
        <ButtonLink href={`/research/${id}`} size="sm" variant="primary">Open Paper</ButtonLink>
        {d.url && <ButtonLink href={d.url} size="sm" target="_blank" rel="noreferrer">arXiv</ButtonLink>}
        {d.links.filter((l) => !/^(paper|pdf)$/i.test(l.label)).slice(0, 2).map((l) => <ButtonLink key={l.url} href={l.url} size="sm" target="_blank" rel="noreferrer">{l.label}</ButtonLink>)}
      </p>
      <Near title="Nearest earlier work" papers={d.earlier} onChoose={onChoose} />
      <Near title="Later work near it" papers={d.later} onChoose={onChoose} />
      {(d.earlier.length > 0 || d.later.length > 0) && <p className="fr-card__note">Nearest by meaning, not by citation.</p>}
      <AskBox scope={scope} chips={['What does this change for a product team?', 'What is the strongest reason to doubt it?', 'How does it compare with earlier work?']} />
    </div>
  );
}

function TopicCard({ t, count, leaders, onChoose }: { t: TopicInfo; count: number; leaders: Leader[]; onChoose: (id: string, day: string) => void }) {
  return (
    <div className="fr-card">
      <p className="fr-card__meta">Topic{TREND[t.trend] ? ` · ${TREND[t.trend]}` : ''}</p>
      <h3>{t.label}</h3>
      <p className="fr-card__title">{count} papers in view · {t.recent} strong in the last two weeks</p>
      {t.points.length > 0 ? <ul className="pp-points">{t.points.map((x) => <li key={x}>{x}</li>)}</ul> : <p>{t.about}</p>}
      <Near title="At the frontier here" papers={leaders.slice(0, 3)} onChoose={onChoose} />
      <p className="fr-card__go"><ButtonLink href={`/research/topics/${t.slug}`} size="sm">Open {t.label}</ButtonLink></p>
      <AskBox scope={`In recent AI research on ${t.label.toLowerCase()}:`} chips={['What changed over the past month?', 'Which papers disagree with each other?', 'What should a product team do differently?']} />
    </div>
  );
}

function QuestionCard({ x, onChoose }: { x: ResearchQuestion; onChoose: (id: string, day: string | null) => void }) {
  const n = tally(x.papers);
  const side = (s: 'a' | 'b' | 'between', title: string) => {
    const list = x.papers.filter((q) => q.side === s);
    if (!list.length) return null;
    return (
      <div className="fr-near">
        <h4><i className="rh-dot" data-side={s} aria-hidden="true" />{title} ({list.length})</h4>
        <ul>{list.map((q) => <li key={q.id}><button type="button" onClick={() => onChoose(q.id, q.published_at)}>{q.headline.replace(/\.$/, '')}</button><span>{q.why}</span></li>)}</ul>
      </div>
    );
  };
  return (
    <div className="fr-card rh-qs">
      <p className="fr-card__meta">Open question</p>
      <h3>{x.question}</h3>
      <p className="fr-card__lead">{x.summary}</p>
      <p className="fr-card__stand">The evidence {leanText({ side_a: x.side_a, side_b: x.side_b, a: n.a, b: n.b })}{n.mid ? `, with ${n.mid} saying it depends` : ''}.</p>
      {side('a', x.side_a)}
      {side('b', x.side_b)}
      {side('between', 'It depends')}
      <AskBox scope={`${x.question}`} chips={['What does the recent research show?', 'What would settle this?']} />
    </div>
  );
}

function HomeCard({ moved, leaders, topics, onChoose, onTopic, onQuestion }: {
  moved: FrontierLine[]; leaders: Leader[]; topics: TopicInfo[]; onChoose: (id: string, day: string) => void; onTopic: (slug: string) => void; onQuestion: (id: string) => void;
}) {
  const dayOf = new Map(leaders.map((l) => [l.id, l.day]));
  return (
    <div className="fr-card">
      <p className="fr-card__meta">The frontier now</p>
      <h3>Where the research stands</h3>
      {moved.length > 0 && (
        <ul className="pp-points">
          {moved.map((m) => (
            <li key={m.text}>
              {m.text}{' '}
              {m.paper && dayOf.has(m.paper) && <button type="button" className="fr-link" onClick={() => onChoose(m.paper!, dayOf.get(m.paper!)!)}>Show it</button>}
              {m.topic && <button type="button" className="fr-link" onClick={() => onTopic(m.topic!)}>Show the topic</button>}
              {m.question && <button type="button" className="fr-link" onClick={() => onQuestion(m.question!)}>Show the question</button>}
            </li>
          ))}
        </ul>
      )}
      <Near title="New ground in the last two weeks" papers={leaders.slice(0, 5).map((l) => ({ ...l, line: `${l.line} (${topics.find((t) => t.slug === l.topic)?.label ?? l.topic})` }))} onChoose={onChoose} />
      <p className="fr-card__note">Choose a dot, a topic or a question to read about it here.</p>
      <AskBox scope="Across recent AI research papers:" chips={['Where is the work moving fastest?', 'What are researchers disagreeing about most?']} />
    </div>
  );
}
