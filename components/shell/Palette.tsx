'use client';

// The command palette (Native, 2026-12-06), opened with ⌘K or Search. One
// field over grouped results: Ask Atlas with what you typed, your chats, every
// page you can open, and window actions. Arrows move, Enter opens, Esc closes
// and returns focus. Records (claims, signals) come in through Ask Atlas: the
// chat is the search engine for the record.

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/ui';
import { ALL_GROUPS, canSee, type NavViewer } from '@/lib/nav';
import { useAskConvos } from '@/components/ask/store';
import { GROUP_ICON, GROUP_SHORT, LEAF_ICON } from './nav-meta';
import { closePalette, requestAsk, setActiveChat, setAppearance, toggleSidebar, usePalette } from './shell-state';

interface Item { id: string; group: string; label: string; detail?: string; icon: IconName; kbd?: string; run: () => void }

function score(text: string, q: string): number {
  if (!q) return 1;
  const t = text.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((w) => t.includes(w))) return 0;
  return t.startsWith(words[0]) ? 3 : t.includes(` ${words[0]}`) ? 2 : 1;
}

export default function Palette({ viewer }: { viewer: NavViewer }) {
  const { open, query: initialQuery } = usePalette();
  if (!open) return null;
  return <PaletteDialog viewer={viewer} initialQuery={initialQuery} />;
}

function PaletteDialog({ viewer, initialQuery }: { viewer: NavViewer; initialQuery: string }) {
  const router = useRouter();
  const path = usePathname() ?? '/';
  const convos = useAskConvos();
  const signedIn = viewer.admin || viewer.portal;
  const [q, setQ] = useState(initialQuery);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    inputRef.current?.focus();
    return () => { (opener.current as HTMLElement | null)?.focus?.(); };
  }, []);

  const go = (href: string) => { closePalette(); router.push(href); };

  const items: Item[] = (() => {
    const out: Item[] = [];
    const query = q.trim();
    if (signedIn && query) {
      out.push({ id: 'ask', group: 'Ask', label: `Ask Halftone: “${query}”`, icon: 'bubble', kbd: '↵', run: () => { closePalette(); requestAsk(query); if (path !== '/') router.push('/'); } });
    }
    if (signedIn) {
      for (const c of convos.slice(0, 40)) {
        if (score(c.title, query)) out.push({ id: `c-${c.id}`, group: 'Chats', label: c.title || 'New chat', icon: 'bubble', run: () => { closePalette(); setActiveChat(c.id); if (path !== '/') router.push('/'); } });
      }
    }
    for (const g of ALL_GROUPS) {
      if (!canSee(g.access, viewer)) continue;
      const gName = GROUP_SHORT[g.key] ?? g.label;
      if (g.key === 'home') continue;
      if (score(`${gName} ${g.label}`, query)) out.push({ id: `g-${g.key}`, group: 'Go To', label: gName, icon: GROUP_ICON[g.key] ?? 'layers', run: () => go(g.href) });
      for (const l of g.children) {
        if (l.hidden || l.href === g.href || !canSee(l.access, viewer)) continue;
        if (score(`${gName} ${l.label}`, query)) out.push({ id: `l-${l.href}`, group: 'Go To', label: l.label, detail: gName, icon: LEAF_ICON[l.href] ?? GROUP_ICON[g.key] ?? 'layers', run: () => go(l.href) });
      }
    }
    const actions: Item[] = [
      ...(signedIn ? [{ id: 'a-new', group: 'Actions', label: 'New Chat', icon: 'compose' as IconName, kbd: '⇧⌘O', run: () => { closePalette(); setActiveChat(null); if (path !== '/') router.push('/'); } }] : []),
      { id: 'a-sidebar', group: 'Actions', label: 'Toggle Sidebar', icon: 'sidebarL', kbd: '⌘\\', run: () => { closePalette(); toggleSidebar(); } },
      { id: 'a-light', group: 'Actions', label: 'Appearance: Light', icon: 'sun', run: () => { closePalette(); setAppearance('light'); } },
      { id: 'a-dark', group: 'Actions', label: 'Appearance: Dark', icon: 'moon', run: () => { closePalette(); setAppearance('dark'); } },
      { id: 'a-auto', group: 'Actions', label: 'Appearance: Match the Mac', icon: 'display', run: () => { closePalette(); setAppearance('auto'); } },
      ...(signedIn ? [] : [{ id: 'a-signin', group: 'Actions', label: 'Sign In', icon: 'person' as IconName, run: () => go('/login') }]),
    ];
    for (const a of actions) if (score(a.label, query)) out.push(a);
    return out;
  })();

  const at = Math.min(sel, Math.max(0, items.length - 1));
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); closePalette(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(Math.min(s, items.length - 1) + 1, items.length - 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(Math.min(s, items.length - 1) - 1, 0)); return; }
    if (e.key === 'Enter') { e.preventDefault(); items[at]?.run(); }
  }

  return (
    <div className="palette" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closePalette(); }}>
      <div className="palette__panel" role="dialog" aria-modal="true" aria-label="Search and commands" onKeyDown={onKey}>
        <div className="palette__input-row">
          <Icon name="search" size={20} />
          <input
            ref={inputRef}
            className="palette__input"
            placeholder={signedIn ? 'Ask Halftone, open a chat, or go to a page' : 'Go to a page'}
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[at] ? `pal-${at}` : undefined}
            aria-autocomplete="list"
          />
          <span className="kbd">esc</span>
        </div>
        <div className="palette__list" id="palette-list" role="listbox" ref={listRef} aria-label="Results">
          {items.length === 0 && <p className="palette__empty">Nothing matches “{q}”. {signedIn ? 'Type a question and press Return to ask Halftone.' : 'Sign in to ask Halftone.'}</p>}
          {items.map((it, i) => {
            const head = i === 0 || items[i - 1].group !== it.group ? <div className="menu__header" role="presentation">{it.group}</div> : null;
            return (
              <div key={it.id}>
                {head}
                <div
                  id={`pal-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === at}
                  className="menu__item"
                  onMouseMove={() => setSel(i)}
                  onClick={() => it.run()}
                >
                  <Icon name={it.icon} />
                  <span className="menu__text"><span className="menu__label">{it.label}</span>{it.detail && <span className="menu__detail">{it.detail}</span>}</span>
                  {it.kbd && <span className="menu__kbd">{it.kbd}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="palette__foot">
          <span><span className="kbd">↑</span><span className="kbd">↓</span> Move</span>
          <span><span className="kbd">↵</span> Open</span>
          <span><span className="kbd">esc</span> Close</span>
        </div>
      </div>
    </div>
  );
}
