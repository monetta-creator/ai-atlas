'use client';

// Puts a page's own toolbar items (the chat's model picker, a page action)
// into the window toolbar's slot (#toolbar-slot in Toolbar.tsx). The slot is
// server-rendered with the chrome, so it exists at hydration; the server
// snapshot is null, which renders nothing until the client takes over.
import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const noop = () => () => {};
const slot = () => document.getElementById('toolbar-slot');

export default function ToolbarPortal({ children }: { children: ReactNode }) {
  const el = useSyncExternalStore(noop, slot, () => null);
  return el ? createPortal(children, el) : null;
}
