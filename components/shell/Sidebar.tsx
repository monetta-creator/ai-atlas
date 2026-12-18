'use client';

// The window's source list (Native, 2026-12-06), rendered once by the root
// layout through Header. Top to bottom: the brand with New Chat, Search (opens
// the palette), Atlas (the chat), Chats for signed-in viewers, Library (every
// portal the viewer can see), Desk for admins, Help, then the run indicator
// and the account menu. Under 960px it is an overlay opened from the toolbar.

import BrandMark from '@/components/BrandMark';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, Kbd, MenuButton, type MenuEntry } from '@/components/ui';
import { NAV_ISLAND, canSee, isActiveGroup, portalGroups, type NavCounts, type NavViewer } from '@/lib/nav';
import { useLiveNavCounts } from '@/lib/nav-counts-client';
import { usePathnameChange } from '@/lib/use-route-change';
import { deleteConvo, useAskConvos, type AskConvo } from '@/components/ask/store';
import { toggleEditModeAction, togglePreviewAction } from '@/lib/actions';
import { logout } from '@/app/login/actions';
import AgentOrb from '@/components/agent/AgentOrb';
import JobsIndicator from '@/components/jobs/JobsIndicator';
import FeedbackButtons from '@/components/feedback/FeedbackButtons';
import type { AgentPulse } from '@/lib/agent/types';
import { GROUP_ICON, GROUP_SHORT, LEAF_ICON } from './nav-meta';
import {
  closeOverlay, initSidebar, openPalette, setActiveChat, setAppearance, useActiveChat, useAppearance,
} from './shell-state';

export interface SidebarViewer { admin: boolean; showAdmin: boolean; preview: boolean; editing: boolean; portal: boolean }

const DAY = 86_400_000;
function chatGroups(convos: AskConvo[]) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = start.getTime();
  const out: { label: string; items: AskConvo[] }[] = [
    { label: 'Today', items: [] }, { label: 'Previous 7 Days', items: [] }, { label: 'Earlier', items: [] },
  ];
  for (const c of convos) out[c.updatedAt >= today ? 0 : c.updatedAt >= today - 7 * DAY ? 1 : 2].items.push(c);
  return out.filter((g) => g.items.length);
}

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export default function Sidebar({ viewer, counts, agentPulse, shareToken }: {
  viewer: SidebarViewer;
  counts: NavCounts | null;
  agentPulse: AgentPulse | null;
  shareToken: string;
}) {
  const path = usePathname() ?? '/';
  const router = useRouter();
  const navViewer: NavViewer = { admin: viewer.showAdmin, portal: viewer.portal };
  const live = useLiveNavCounts(counts, viewer.showAdmin);
  const signedIn = viewer.showAdmin || viewer.portal;
  const convos = useAskConvos();
  const active = useActiveChat();
  const appearance = useAppearance();
  const [allChats, setAllChats] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => { initSidebar(); }, []);
  usePathnameChange(() => closeOverlay());
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const groups = portalGroups().filter((g) => canSee(g.access, navViewer));
  const desk = NAV_ISLAND.find((g) => g.key === 'desk');
  const deskLeaves = (desk?.children ?? []).filter((l) => !l.hidden && l.href !== '/agent' && canSee(l.access, navViewer));
  const shownChats = allChats ? convos : convos.slice(0, 8);

  function groupBadge(key: string): number {
    if (!viewer.showAdmin || !live) return 0;
    const g = groups.find((x) => x.key === key);
    return (g?.children ?? []).reduce((n, l) => n + (l.badge && canSee(l.access, navViewer) ? ((live as Partial<Record<string, number>>)[l.badge] ?? 0) : 0), 0);
  }

  function openChat(id: string | null) {
    setActiveChat(id);
    if (path !== '/') router.push('/');
  }

  const roleLabel = viewer.preview ? 'Previewing as Guest' : viewer.showAdmin ? 'Admin' : viewer.portal ? 'Member' : 'Guest';
  const account: MenuEntry[] = [
    { id: 'h-appearance', header: 'Appearance' },
    { id: 'auto', label: 'Match the Mac', icon: 'display', checked: appearance === 'auto', onSelect: () => setAppearance('auto') },
    { id: 'light', label: 'Light', icon: 'sun', checked: appearance === 'light', onSelect: () => setAppearance('light') },
    { id: 'dark', label: 'Dark', icon: 'moon', checked: appearance === 'dark', onSelect: () => setAppearance('dark') },
    { id: 's1', separator: true },
    ...(viewer.showAdmin ? ([
      { id: 'edit', label: 'Edit Mode', checked: viewer.editing, onSelect: () => { void toggleEditModeAction(); } },
      { id: 'preview', label: 'Preview as Guest', icon: 'eye', onSelect: () => { void togglePreviewAction(); } },
      { id: 'share', label: 'Copy Share Link', icon: 'link', detail: 'Read-only, no sign-in', onSelect: () => { void copyText(`${window.location.origin}/share?t=${encodeURIComponent(shareToken)}`).then((ok) => setToast(ok ? 'Share link copied' : 'Copy failed')); } },
      { id: 'showcase', label: 'Copy Showcase Link', icon: 'copy', onSelect: () => { void copyText(`${window.location.origin}/showcase`).then((ok) => setToast(ok ? 'Showcase link copied' : 'Copy failed')); } },
      { id: 's2', separator: true },
    ] satisfies MenuEntry[]) : []),
    ...(viewer.preview ? ([
      { id: 'exit-preview', label: 'Exit Preview', icon: 'eye', onSelect: () => { void togglePreviewAction(); } },
      { id: 's3', separator: true },
    ] satisfies MenuEntry[]) : []),
    ...(signedIn ? ([
      { id: 'account', label: 'Account', icon: 'person', href: '/account' },
      { id: 'signout', label: 'Sign Out', icon: 'signout', onSelect: () => { void logout(); } },
    ] satisfies MenuEntry[]) : ([
      { id: 'signin', label: 'Sign In', icon: 'person', href: '/login' },
    ] satisfies MenuEntry[])),
  ];

  return (
    <>
      <nav className="sidebar" aria-label="Sidebar">
        <div className="sidebar__head">
          <Link href="/" className="brand" onClick={() => setActiveChat(null)}>
            <BrandMark size={18} />
            <span>Halftone</span>
          </Link>
          {signedIn && (
            <button type="button" className="btn btn--icon" aria-label="New Chat" title="New Chat (⇧⌘O)" onClick={() => openChat(null)}>
              <Icon name="compose" />
            </button>
          )}
        </div>
        <div className="sidebar__search">
          <button type="button" className="sidebar__searchbtn" onClick={() => openPalette()}>
            <Icon name="search" />
            <span>Search</span>
            <Kbd>⌘K</Kbd>
          </button>
        </div>

        <div className="sidebar__scroll">
          <Link href="/" className="row--nav" aria-current={path === '/' && !active.id ? 'page' : undefined} onClick={() => setActiveChat(null)}>
            <Icon name="bubble" />
            <span className="row__title">Chat</span>
          </Link>

          {signedIn && convos.length > 0 && (
            <section aria-label="Chats">
              {chatGroups(shownChats).map((g) => (
                <div key={g.label}>
                  <h2 className="sidebar__heading">{g.label}</h2>
                  {g.items.map((c) => (
                    <div key={c.id} className="row--chat" data-active={path === '/' && active.id === c.id ? '' : undefined}>
                      <button type="button" className="row--nav" aria-current={path === '/' && active.id === c.id ? 'page' : undefined} onClick={() => openChat(c.id)} title={c.title}>
                        <span className="row__title">{c.title || 'New chat'}</span>
                      </button>
                      <MenuButton
                        label={`Chat options for ${c.title || 'this chat'}`}
                        trigger={<Icon name="more" size={14} />}
                        triggerClass="btn btn--icon btn--sm row--chat__more"
                        align="end"
                        entries={[{ id: 'delete', label: 'Delete Chat', icon: 'trash', onSelect: () => { deleteConvo(c.id); if (active.id === c.id) setActiveChat(null); } }]}
                      />
                    </div>
                  ))}
                </div>
              ))}
              {convos.length > 8 && (
                <button type="button" className="row--nav row--more" onClick={() => setAllChats((v) => !v)}>
                  <span className="row__title">{allChats ? 'Show Fewer' : `Show All ${convos.length} Chats`}</span>
                </button>
              )}
            </section>
          )}

          <section aria-label="Library">
            <h2 className="sidebar__heading">Library</h2>
            {groups.map((g) => {
              const n = groupBadge(g.key);
              return (
                <Link key={g.key} href={g.href} className="row--nav" aria-current={isActiveGroup(path, g) ? 'page' : undefined}>
                  <Icon name={GROUP_ICON[g.key] ?? 'layers'} />
                  <span className="row__title">{GROUP_SHORT[g.key] ?? g.label}</span>
                  {n > 0 && <span className="badge badge--accent" aria-label={`${n} waiting`}>{n > 99 ? '99+' : n}</span>}
                </Link>
              );
            })}
          </section>

          {viewer.showAdmin && (
            <section aria-label="Desk">
              <h2 className="sidebar__heading">Desk</h2>
              <AgentOrb variant="sidebar" initialPulse={agentPulse} />
              {deskLeaves.map((l) => {
                const n = l.badge && live ? (live as Partial<Record<string, number>>)[l.badge] ?? 0 : 0;
                return (
                  <Link key={l.href} href={l.href} className="row--nav" aria-current={path === l.href || path.startsWith(`${l.href}/`) ? 'page' : undefined}>
                    <Icon name={LEAF_ICON[l.href] ?? 'tray'} />
                    <span className="row__title">{l.label}</span>
                    {n > 0 && <span className="badge badge--accent">{n > 99 ? '99+' : n}</span>}
                  </Link>
                );
              })}
              <Link href="/kit" className="row--nav" aria-current={path === '/kit' ? 'page' : undefined}>
                <Icon name="palette" />
                <span className="row__title">Design Kit</span>
              </Link>
            </section>
          )}

          <section aria-label="Help">
            <h2 className="sidebar__heading">Help</h2>
            <Link href="/education" className="row--nav" aria-current={path.startsWith('/education') ? 'page' : undefined}>
              <Icon name="cap" /><span className="row__title">Education</span>
            </Link>
            <Link href="/about" className="row--nav" aria-current={path.startsWith('/about') ? 'page' : undefined}>
              <Icon name="info" /><span className="row__title">About</span>
            </Link>
            <FeedbackButtons variant="sidebar" />
          </section>
        </div>

        <div className="sidebar__foot">
          <JobsIndicator enabled={signedIn} variant="sidebar" />
          <MenuButton
            label="Account and appearance"
            placement="above"
            triggerClass="sidebar__account"
            trigger={
              <>
                <span className="avatar" aria-hidden="true"><Icon name="person" size={14} /></span>
                <span className="sidebar__who"><span>{signedIn ? 'Signed In' : 'Not Signed In'}</span><span className="c-3">{roleLabel}</span></span>
                <Icon name="upDown" size={12} />
              </>
            }
            entries={account}
          />
        </div>
      </nav>
      <div className="sidebar-scrim" aria-hidden="true" onClick={() => closeOverlay()} />
      {toast && <div className="toast is-shown" role="status">{toast}</div>}
    </>
  );
}
