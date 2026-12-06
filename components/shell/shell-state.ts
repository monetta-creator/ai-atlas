'use client';

// Window state shared by the shell (Native, 2026-12-06): whether the sidebar
// is collapsed (desktop, persisted) or open as an overlay (narrow windows),
// whether the palette is open, and which chat the Atlas home shows. Module
// stores read through useSyncExternalStore, so the sidebar, toolbar, palette
// and the chat workspace agree without a context provider, and the state
// survives client navigation (the chrome renders once in the root layout).

import { useSyncExternalStore } from 'react';

type Listener = () => void;
function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next: T) { if (Object.is(next, value)) return; value = next; listeners.forEach((l) => l()); },
    subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
  };
}

const PREFS = 'atlas-console';
function readPref<T>(key: string, fallback: T): T {
  try { const s = JSON.parse(localStorage.getItem(PREFS) || '{}'); return key in s ? (s[key] as T) : fallback; } catch { return fallback; }
}
export function writePref(key: string, value: unknown) {
  try { const s = JSON.parse(localStorage.getItem(PREFS) || '{}'); s[key] = value; localStorage.setItem(PREFS, JSON.stringify(s)); } catch { /* private mode */ }
}

// ---- sidebar: collapsed on wide windows, overlay-open on narrow ones ----
const collapsed = createStore<boolean | null>(null); // null until read on the client
const overlay = createStore(false);
function readCollapsed() { if (collapsed.get() === null) collapsed.set(readPref<string>('sidebar', 'shown') === 'hidden'); return collapsed.get() ?? false; }
export const NARROW_QUERY = '(max-width: 959px)';

function applySidebarAttr() {
  const root = document.documentElement;
  if (readCollapsed()) root.setAttribute('data-sidebar', 'hidden'); else root.removeAttribute('data-sidebar');
  if (overlay.get()) root.setAttribute('data-sidebar-open', ''); else root.removeAttribute('data-sidebar-open');
}
export function toggleSidebar() {
  if (window.matchMedia(NARROW_QUERY).matches) { overlay.set(!overlay.get()); }
  else { const next = !readCollapsed(); collapsed.set(next); writePref('sidebar', next ? 'hidden' : 'shown'); }
  applySidebarAttr();
}
export function closeOverlay() { if (overlay.get()) { overlay.set(false); applySidebarAttr(); } }
export function initSidebar() { applySidebarAttr(); }
export function useSidebarHidden(): boolean {
  return useSyncExternalStore(collapsed.subscribe, readCollapsed, () => false);
}
export function useOverlayOpen(): boolean {
  return useSyncExternalStore(overlay.subscribe, overlay.get, () => false);
}

// ---- palette ----
const palette = createStore<{ open: boolean; query: string }>({ open: false, query: '' });
export function openPalette(query = '') { palette.set({ open: true, query }); }
export function closePalette() { palette.set({ open: false, query: '' }); }
export function usePalette() { return useSyncExternalStore(palette.subscribe, palette.get, palette.get); }

// ---- the chat the home page shows ----
// null = a new, empty chat. The sidebar sets it; the workspace reads it.
const activeChat = createStore<{ id: string | null; nonce: number }>({ id: null, nonce: 0 });
export function setActiveChat(id: string | null) { activeChat.set({ id, nonce: activeChat.get().nonce + 1 }); }
export function useActiveChat() { return useSyncExternalStore(activeChat.subscribe, activeChat.get, activeChat.get); }
export function getActiveChatId() { return activeChat.get().id; }

// ---- a question to ask: the palette's "Ask Atlas" hands it to the chat ----
// The workspace takes it once (takeAsk) and sends it as a new turn.
const pendingAsk = createStore<{ text: string; nonce: number } | null>(null);
export function requestAsk(text: string) { pendingAsk.set({ text, nonce: (pendingAsk.get()?.nonce ?? 0) + 1 }); }
export function usePendingAsk() { return useSyncExternalStore(pendingAsk.subscribe, pendingAsk.get, () => null); }
export function takeAsk(): string | null { const p = pendingAsk.get(); pendingAsk.set(null); return p?.text ?? null; }

// ---- appearance: Auto follows the Mac; Light / Dark force it ----
export type Appearance = 'auto' | 'light' | 'dark';
const appearance = createStore<Appearance | null>(null);
function readAppearance(): Appearance {
  if (appearance.get() === null) {
    const a = document.documentElement.getAttribute('data-theme');
    appearance.set(a === 'dark' || a === 'light' ? a : 'auto');
  }
  return appearance.get() ?? 'auto';
}
export function setAppearance(a: Appearance) {
  appearance.set(a);
  const root = document.documentElement;
  if (a === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', a);
  writePref('theme', a);
}
export function useAppearance(): Appearance {
  return useSyncExternalStore(appearance.subscribe, readAppearance, () => 'auto');
}
