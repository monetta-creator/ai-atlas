'use client';

// Kit primitives that hold state or listen for keys (Native, 2026-12-06):
// segmented control, switch, menu button, popover, inspector. Keyboard
// behaviour follows the Mac: arrows move, Enter or Space chooses, Esc closes
// and returns focus to the control that opened it.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from './icons';
import { Kbd } from './controls';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ---- Segmented control ----
export function Segmented<T extends string>({ items, value, onChange, label, size }: {
  items: { value: T; label: ReactNode; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div className={cx('segmented', size === 'sm' && 'segmented--sm')} role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.value} type="button" aria-pressed={it.value === value} onClick={() => onChange(it.value)}>
          {it.icon && <Icon name={it.icon} size={14} />}{it.label}
        </button>
      ))}
    </div>
  );
}

// ---- Switch ----
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} />;
}

// ---- Menu ----
export interface MenuItem {
  id: string;
  label: ReactNode;
  icon?: IconName;
  detail?: ReactNode;
  kbd?: string;
  href?: string;
  checked?: boolean;          // a radio-style choice shows a check
  disabled?: boolean;
  onSelect?: () => void;
}
export type MenuEntry = MenuItem | { separator: true; id: string } | { header: ReactNode; id: string };
const isItem = (e: MenuEntry): e is MenuItem => !('separator' in e) && !('header' in e);

type Pos = { top?: number; bottom?: number; left?: number; right?: number; origin: string };
function placeFrom(el: HTMLElement, placement: 'below' | 'above', align: 'start' | 'end'): Pos {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const pos: Pos = { origin: `${placement === 'below' ? 'top' : 'bottom'} ${align === 'start' ? 'left' : 'right'}` };
  if (placement === 'below') pos.top = Math.min(r.bottom + 4, vh - 40); else pos.bottom = Math.max(vh - r.top + 4, 8);
  if (align === 'start') pos.left = Math.max(8, Math.min(r.left, vw - 220)); else pos.right = Math.max(8, vw - r.right);
  return pos;
}

// A button that opens a menu of choices. `trigger` renders the button's
// content; the button itself carries `triggerClass`.
export function MenuButton({ label, trigger, triggerClass = 'btn btn--icon', entries, placement = 'below', align = 'start', menuClass }: {
  label: string;
  trigger: ReactNode;
  triggerClass?: string;
  entries: MenuEntry[];
  placement?: 'below' | 'above';
  align?: 'start' | 'end';
  menuClass?: string;
}) {
  const [pos, setPos] = useState<Pos | null>(null);
  const [active, setActive] = useState(-1);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const items = entries.filter(isItem);
  const open = pos !== null;

  function openMenu(fromKeyboard: boolean) {
    if (!btnRef.current) return;
    setPos(placeFrom(btnRef.current, placement, align));
    setActive(fromKeyboard ? items.findIndex((i) => !i.disabled) : -1);
  }
  function close(refocus = true) {
    setPos(null);
    setActive(-1);
    if (refocus) btnRef.current?.focus();
  }
  function choose(item: MenuItem) {
    if (item.disabled) return;
    close(!item.href);
    item.onSelect?.();
  }

  useEffect(() => {
    if (!open) return;
    menuRef.current?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setPos(null); setActive(-1);
    };
    const onResize = () => { setPos(null); setActive(-1); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('resize', onResize); };
  }, [open]);

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') { close(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const at = enabled.indexOf(active);
      const next = e.key === 'ArrowDown' ? enabled[(at + 1) % enabled.length] : enabled[(at - 1 + enabled.length) % enabled.length];
      setActive(next ?? -1);
      return;
    }
    if (e.key === 'Home') { e.preventDefault(); setActive(enabled[0] ?? -1); return; }
    if (e.key === 'End') { e.preventDefault(); setActive(enabled[enabled.length - 1] ?? -1); return; }
    if ((e.key === 'Enter' || e.key === ' ') && active >= 0) {
      e.preventDefault();
      const it = items[active];
      if (it.href) { (menuRef.current?.querySelector(`[data-index="${active}"]`) as HTMLElement | null)?.click(); return; }
      choose(it);
    }
  }

  const indexOf = new Map(items.map((it, i) => [it.id, i]));
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={triggerClass}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => (open ? close() : openMenu(e.detail === 0))}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openMenu(true); } }}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menuRef}
          id={id}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          className={cx('menu', menuClass)}
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, right: pos.right, ['--origin' as string]: pos.origin }}
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          onKeyDown={onMenuKey}
        >
          {entries.map((e) => {
            if ('separator' in e) return <div key={e.id} className="menu__sep" role="separator" />;
            if ('header' in e) return <div key={e.id} className="menu__header" role="presentation">{e.header}</div>;
            const i = indexOf.get(e.id) ?? -1;
            const radio = e.checked !== undefined;
            const body = (
              <>
                {radio ? <span className="menu__check">{e.checked && <Icon name="check" size={12} />}</span> : e.icon ? <Icon name={e.icon} /> : null}
                <span className="menu__text"><span className="menu__label">{e.label}</span>{e.detail && <span className="menu__detail">{e.detail}</span>}</span>
                {e.kbd && <span className="menu__kbd">{e.kbd}</span>}
              </>
            );
            const common = {
              id: `${id}-${i}`,
              'data-index': i,
              role: radio ? 'menuitemradio' : 'menuitem',
              'aria-checked': radio ? e.checked : undefined,
              'aria-disabled': e.disabled || undefined,
              'aria-selected': i === active || undefined,
              className: 'menu__item',
              onPointerEnter: () => !e.disabled && setActive(i),
            } as const;
            return e.href ? (
              <Link key={e.id} href={e.href} tabIndex={-1} {...common} onClick={() => close(false)}>{body}</Link>
            ) : (
              <div key={e.id} {...common} onClick={() => choose(e)}>{body}</div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ---- Popover: an anchored panel of arbitrary content (role dialog) ----
export function Popover({ label, trigger, triggerClass = 'btn btn--icon', children, placement = 'below', align = 'start', width = 300 }: {
  label: string; trigger: ReactNode; triggerClass?: string; children: ReactNode; placement?: 'below' | 'above'; align?: 'start' | 'end'; width?: number;
}) {
  const [pos, setPos] = useState<Pos | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = pos !== null;
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setPos(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);
  return (
    <>
      <button ref={btnRef} type="button" className={triggerClass} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => (open ? setPos(null) : btnRef.current && setPos(placeFrom(btnRef.current, placement, align)))}>
        {trigger}
      </button>
      {open && (
        <div ref={panelRef} id={id} role="dialog" aria-label={label} tabIndex={-1} className="popover popover--floating"
          style={{ position: 'fixed', zIndex: 60, width, top: pos.top, bottom: pos.bottom, left: pos.left, right: pos.right }}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setPos(null); btnRef.current?.focus(); } }}>
          {children}
        </div>
      )}
    </>
  );
}

// ---- Inspector: the right-hand panel a record opens into ----
export function Inspector({ open, onClose, kind, icon = 'claim', code, children, actions }: {
  open: boolean;
  onClose: () => void;
  kind: ReactNode;
  icon?: IconName;
  code?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && ref.current?.contains(document.activeElement)) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <aside ref={ref} className="inspector" data-open={open ? '' : undefined} aria-hidden={!open} aria-label="Inspector" inert={!open}>
      <div className="inspector__panel">
        <header className="inspector__head">
          <span className="inspector__tile" key={String(code ?? kind)}><Icon name={icon} /></span>
          <div><div className="inspector__kind">{kind}</div>{code && <div className="inspector__code">{code}</div>}</div>
          <button type="button" className="btn btn--icon" aria-label="Close inspector" title="Close (Esc)" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="inspector__body">{children}</div>
        {actions && <footer className="inspector__foot">{actions}</footer>}
      </div>
    </aside>
  );
}

// A keyboard shortcut hint for menus and tooltips, shown with Mac glyphs.
export function Shortcut({ keys }: { keys: string }) {
  return <span className="shortcut">{keys.split(' ').map((k) => <Kbd key={k}>{k}</Kbd>)}</span>;
}
