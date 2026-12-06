// Kit controls (Native, 2026-12-06): thin, server-safe wrappers that emit the
// kit classes (components.css + kit.css). Interactive pieces that need state
// (segmented, switch, menu, popover, inspector) live in interactive.tsx.
// docs/design-system.md shows each one; /kit renders every state.

import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { Icon, type IconName } from './icons';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'quiet' | 'danger' | 'icon';
export type ButtonSize = 'sm' | 'md' | 'lg';

type ButtonOwn = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconEnd?: IconName;
  loading?: boolean;
  children?: ReactNode;
  className?: string;
};

function buttonClass({ variant = 'secondary', size = 'md', loading, className }: ButtonOwn) {
  return cx('btn', `btn--${variant}`, size !== 'md' && `btn--${size}`, loading && 'is-loading', className);
}

function ButtonInner({ icon, iconEnd, loading, children, size }: ButtonOwn) {
  const iconSize = size === 'sm' ? 14 : 16;
  return (
    <>
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={iconSize} /> : null}
      {children}
      {iconEnd && <Icon name={iconEnd} size={12} />}
    </>
  );
}

// A push button. variant: primary (the one accent action of a view), secondary
// (default), plain (accent text), quiet (neutral text), danger, icon (square,
// needs aria-label). Title-style labels: "Save Changes", "Ask About This".
export function Button({ variant, size, icon, iconEnd, loading, className, children, type = 'button', ...rest }: ButtonOwn & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={buttonClass({ variant, size, loading, className })} aria-busy={loading || undefined} {...rest}>
      <ButtonInner icon={icon} iconEnd={iconEnd} loading={loading} size={size}>{children}</ButtonInner>
    </button>
  );
}

// The same look on a link (internal routes use next/link).
export function ButtonLink({ href, variant, size, icon, iconEnd, className, children, ...rest }: ButtonOwn & { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const inner = <ButtonInner icon={icon} iconEnd={iconEnd} size={size}>{children}</ButtonInner>;
  const cls = buttonClass({ variant, size, className });
  return href.startsWith('/') ? <Link href={href} className={cls} {...rest}>{inner}</Link> : <a href={href} className={cls} {...rest}>{inner}</a>;
}

// An icon-only button. The label is required: it is the accessible name and
// the hover tooltip.
export function IconButton({ icon, label, size, pressed, className, type = 'button', ...rest }: { icon: IconName; label: string; size?: ButtonSize; pressed?: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button type={type} className={cx('btn', 'btn--icon', size === 'sm' && 'btn--sm', className)} aria-label={label} title={label} aria-pressed={pressed} {...rest}>
      <Icon name={icon} size={size === 'sm' ? 14 : 16} />
    </button>
  );
}

// ---- Fields ----
export function Field({ label, hint, error, htmlFor, children, className }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('field', error ? 'field--error' : null, className)}>
      {label && <label className="field__label" htmlFor={htmlFor}>{label}</label>}
      {children}
      {(error || hint) && <p className="field__hint" role={error ? 'alert' : undefined}>{error ?? hint}</p>}
    </div>
  );
}
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('input', className)} {...rest} />;
}
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx('input', className)} {...rest} />;
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx('input', className)} {...rest}>{children}</select>;
}
// A quieter field identified by its magnifier; label it with aria-label.
export function SearchField({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx('search', className)}>
      <Icon name="search" />
      <input type="search" className="field__input" {...rest} />
    </label>
  );
}
export function Checkbox({ label, className, ...rest }: { label: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx('checkbox', className)}>
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}

// ---- Small marks ----
// A filter chip. As a toggle it carries aria-pressed; as a link, data-active.
export function Chip({ pressed, count, href, children, className, ...rest }: { pressed?: boolean; count?: number | string; href?: string; children: ReactNode; className?: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const inner = <>{children}{count !== undefined && <span className="chip__count">{count}</span>}</>;
  if (href) {
    return <Link href={href} className={cx('chip', className)} aria-current={pressed ? 'true' : undefined} data-active={pressed ? '' : undefined}>{inner}</Link>;
  }
  return <button type="button" className={cx('chip', className)} aria-pressed={pressed} {...rest}>{inner}</button>;
}

export type Tone = 'neutral' | 'accent' | 'positive' | 'warning' | 'critical' | 'supports' | 'contradicts';
export function Badge({ tone, icon, children, className, title }: { tone?: Tone; icon?: IconName; children: ReactNode; className?: string; title?: string }) {
  return <span className={cx('badge', tone && `badge--${tone}`, className)} title={title}>{icon && <Icon name={icon} />}{children}</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function Avatar({ name, size, icon }: { name?: string | null; size?: 'md' | 'lg'; icon?: IconName }) {
  const initial = (name ?? '').trim().charAt(0).toUpperCase();
  return (
    <span className={cx('avatar', size === 'lg' && 'avatar--lg')} aria-hidden="true">
      {initial || <Icon name={icon ?? 'person'} />}
    </span>
  );
}

// The Mac tick spinner. Only rendered while something is actually loading.
export function Spinner({ label }: { label?: string }) {
  const ticks = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const x1 = 8 + Math.sin(a) * 3.5, y1 = 8 - Math.cos(a) * 3.5;
    const x2 = 8 + Math.sin(a) * 6, y2 = 8 - Math.cos(a) * 6;
    return <line key={i} x1={x1.toFixed(2)} y1={y1.toFixed(2)} x2={x2.toFixed(2)} y2={y2.toFixed(2)} opacity={(0.25 + (i / 8) * 0.75).toFixed(2)} />;
  });
  return (
    <svg className="spinner" viewBox="0 0 16 16" role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {ticks}
    </svg>
  );
}

export function Progress({ value, label }: { value?: number | null; label: string }) {
  const indeterminate = value === undefined || value === null;
  const pct = indeterminate ? undefined : Math.max(0, Math.min(100, value));
  return (
    <div className={cx('progress', indeterminate && 'progress--indeterminate')} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="progress__value" style={pct === undefined ? undefined : { width: `${pct}%` }} />
    </div>
  );
}

export function Divider() {
  return <hr className="divider" />;
}

// An empty state invites the next action; never a dead end.
export function Empty({ icon = 'tray', title, children, action }: { icon?: IconName; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__icon"><Icon name={icon} /></div>
      <p className="empty__title">{title}</p>
      {children && <p className="empty__text">{children}</p>}
      {action}
    </div>
  );
}
