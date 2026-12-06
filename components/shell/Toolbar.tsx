'use client';

// The window toolbar (Native, 2026-12-06): a sticky glass bar across the top
// of the content column. Left: the sidebar toggle and where you are (the
// section, then the page within it). Right: a slot pages can portal their own
// items into (#toolbar-slot; the chat puts its model picker there) and Search.
// Global shortcuts live here because the toolbar renders on every page with
// chrome: ⌘K palette, ⌘\ sidebar, ⇧⌘O new chat.

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, Kbd } from '@/components/ui';
import { groupFor, leafFor } from '@/lib/nav';
import { GROUP_SHORT } from './nav-meta';
import { openPalette, setActiveChat, toggleSidebar, useActiveChat, usePalette } from './shell-state';
import { useAskConvos } from '@/components/ask/store';

export default function Toolbar({ signedIn }: { signedIn: boolean }) {
  const path = usePathname() ?? '/';
  const router = useRouter();
  const palette = usePalette();
  const active = useActiveChat();
  const convos = useAskConvos();
  const [scrolled, setScrolled] = useState(false);

  const group = groupFor(path);
  const leaf = group ? leafFor(path, group) : null;
  const onHome = path === '/';
  const title = onHome ? 'Atlas' : group ? GROUP_SHORT[group.key] ?? group.label : 'The AI Atlas';
  const chatTitle = onHome && active.id ? convos.find((c) => c.id === active.id)?.title ?? null : null;
  const sub = chatTitle ?? (!onHome && leaf && group && leaf.href !== group.href ? leaf.label : null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'k' && !e.shiftKey) { e.preventDefault(); if (!palette.open) openPalette(); return; }
      if (e.key === '\\') { e.preventDefault(); toggleSidebar(); return; }
      if (k === 'o' && e.shiftKey && signedIn) { e.preventDefault(); setActiveChat(null); if (window.location.pathname !== '/') router.push('/'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [palette.open, router, signedIn]);

  return (
    <header className="toolbar" data-scrolled={scrolled ? '' : undefined}>
      <button type="button" className="btn btn--icon" aria-label="Toggle Sidebar" title="Toggle Sidebar (⌘\)" onClick={() => toggleSidebar()}>
        <Icon name="sidebarL" />
      </button>
      <div className="toolbar__title">
        {group && !onHome && leaf && leaf.href !== group.href ? (
          <p className="toolbar__h"><Link href={group.href}>{title}</Link></p>
        ) : (
          <p className="toolbar__h">{title}</p>
        )}
        {sub && <p className="toolbar__sub">{sub}</p>}
      </div>
      <div className="toolbar__items" id="toolbar-slot" />
      <button type="button" className="toolbar__search" onClick={() => openPalette()} aria-label="Search and commands" title="Search and commands (⌘K)">
        <Icon name="search" />
        <span>Search</span>
        <Kbd>⌘K</Kbd>
      </button>
    </header>
  );
}
