// The one icon family (Native, 2026-12-06): a 16px grid, 1.5px stroke, round
// caps and joins, drawn to sit beside 13px SF Pro text the way SF Symbols do.
// Styling comes from kit.css `.icon` (stroke: currentColor). Paths are static
// constants, so rendering them as markup is safe. Add a glyph here, never
// inline an <svg> in a page: one family keeps the weight consistent.

const PATHS = {
  // actions
  compose: '<path d="M13.5 8.5v3.75a1.75 1.75 0 0 1-1.75 1.75h-8A1.75 1.75 0 0 1 2 12.25v-8A1.75 1.75 0 0 1 3.75 2.5H7.5"/><path d="M11.6 2.4a1.4 1.4 0 0 1 2 2L8.5 9.5l-2.6.6.6-2.6z"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  x: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  check: '<path d="m3.5 8.5 3 3 6-7"/>',
  up: '<path d="M8 13V3.5M4 7.5l4-4 4 4"/>',
  stop: '<rect x="4.75" y="4.75" width="6.5" height="6.5" rx="1.25" fill="currentColor" stroke="none"/>',
  play: '<path d="M5.25 3.25v9.5l7.5-4.75z" stroke-linejoin="round"/>',
  sliders: '<path d="M2.25 4.75h7.25M12.5 4.75h1.25M2.25 11.25h1.25M6.5 11.25h7.25"/><circle cx="11" cy="4.75" r="1.5"/><circle cx="5" cy="11.25" r="1.5"/>',
  share: '<path d="M8 9.75V2.25M5.25 5 8 2.25 10.75 5"/><path d="M5.5 7.25H4.25a.75.75 0 0 0-.75.75v5.25c0 .41.34.75.75.75h7.5c.41 0 .75-.34.75-.75V8a.75.75 0 0 0-.75-.75H10.5"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3.75A1.25 1.25 0 0 0 9.25 2.5h-5.5A1.25 1.25 0 0 0 2.5 3.75v5.5a1.25 1.25 0 0 0 1.25 1.25H5.5"/>',
  retry: '<path d="M13 8a5 5 0 1 1-1.47-3.54"/><path d="M13 2.75v3h-3"/>',
  download: '<path d="M8 2.25v8M4.75 7 8 10.25 11.25 7"/><path d="M2.75 11v1.5c0 .41.34.75.75.75h9c.41 0 .75-.34.75-.75V11"/>',
  envelope: '<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="m2.75 4.75 5.25 4 5.25-4"/>',
  trash: '<path d="M2.75 4.25h10.5M6.25 4.25V2.75h3.5v1.5M4 4.25l.6 8.6a1.25 1.25 0 0 0 1.25 1.15h4.3a1.25 1.25 0 0 0 1.25-1.15l.6-8.6"/>',
  pencil: '<path d="M10.9 2.6a1.5 1.5 0 0 1 2.1 2.1L5.5 12.2l-2.9.8.8-2.9z"/>',
  pin: '<path d="M10 1.75 14.25 6l-1.9.6-2.6 2.6.3 3-1.3 1.3-6.25-6.25L3.8 6l3 .3 2.6-2.6z"/><path d="m5.1 10.9-3.35 3.35"/>',
  link: '<path d="M6.75 9.25a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-.6.6M9.25 6.75a2.5 2.5 0 0 0-3.5 0l-2 2a2.5 2.5 0 0 0 3.5 3.5l.6-.6"/>',
  open: '<path d="M5.5 10.5l5-5M6.75 5.5h3.75v3.75"/>',
  filter: '<path d="M2 3.5h12L9.5 8.75v4L6.5 14V8.75z"/>',
  more: '<circle cx="3.5" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r="1" fill="currentColor" stroke="none"/>',
  menu: '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>',
  sparkles: '<path d="M7 2.5l1.1 3.1L11 6.7 8.1 7.8 7 11 5.9 7.8 3 6.7l2.9-1.1z"/><path d="M12 9.5l.55 1.45L14 11.5l-1.45.55L12 13.5l-.55-1.45L10 11.5l1.45-.55z"/>',
  slash: '<path d="M10.5 2.5 5.5 13.5"/>',
  at: '<circle cx="8" cy="8" r="2.5"/><path d="M10.5 8v1a2 2 0 0 0 4 0V8a6.5 6.5 0 1 0-2.6 5.2"/>',
  eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  signout: '<path d="M9.5 3H3.75A1.25 1.25 0 0 0 2.5 4.25v7.5A1.25 1.25 0 0 0 3.75 13H9.5"/><path d="M6.5 8h7.25M11 5.25 13.75 8 11 10.75"/>',

  // chevrons and arrows
  chevDown: '<path d="m4.5 6.25 3.5 3.5 3.5-3.5"/>',
  chevUp: '<path d="m4.5 9.75 3.5-3.5 3.5 3.5"/>',
  chevRight: '<path d="m6.25 3.75 4.25 4.25-4.25 4.25"/>',
  chevLeft: '<path d="M9.75 3.75 5.5 8l4.25 4.25"/>',
  upDown: '<path d="m5 6 3-3 3 3M5 10l3 3 3-3"/>',
  arrowR: '<path d="M2.5 8h10M9 4.5 12.5 8 9 11.5"/>',
  arrowL: '<path d="M13.5 8h-10M7 4.5 3.5 8 7 11.5"/>',

  // window
  sidebarL: '<rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2"/><path d="M6 2.75v10.5M3.5 5.5h1M3.5 7.5h1"/>',
  sidebarR: '<rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2"/><path d="M10 2.75v10.5M11.5 5.5h1M11.5 7.5h1"/>',

  // status and evidence
  info: '<circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v4"/><circle cx="8" cy="4.9" r=".75" fill="currentColor" stroke="none"/>',
  question: '<circle cx="8" cy="8" r="6.25"/><path d="M6.2 6.2a1.85 1.85 0 1 1 2.6 1.7c-.5.22-.8.6-.8 1.1v.3"/><circle cx="8" cy="11.4" r=".65" fill="currentColor" stroke="none"/>',
  warning: '<path d="M8 2.25 14.25 13.25H1.75z"/><path d="M8 6.5v3"/><circle cx="8" cy="11.25" r=".65" fill="currentColor" stroke="none"/>',
  checkCircle: '<circle cx="8" cy="8" r="6.25"/><path d="m5.4 8.2 1.8 1.8 3.4-3.8"/>',
  shield: '<path d="M8 1.75 13 3.5v4c0 3.1-2.1 5.5-5 6.75C5.1 13 3 10.6 3 7.5v-4z"/><path d="m5.75 8 1.6 1.6L10.5 6.5"/>',
  plusC: '<circle cx="8" cy="8" r="6.25"/><path d="M8 5.25v5.5M5.25 8h5.5"/>',
  minusC: '<circle cx="8" cy="8" r="6.25"/><path d="M5.25 8h5.5"/>',
  equalC: '<circle cx="8" cy="8" r="6.25"/><path d="M5.5 6.9h5M5.5 9.1h5"/>',
  clock: '<circle cx="8" cy="8" r="6.25"/><path d="M8 4.5V8l2.25 1.5"/>',
  calendar: '<rect x="2.25" y="3.25" width="11.5" height="10.5" rx="1.75"/><path d="M2.25 6.75h11.5M5.25 1.75v3M10.75 1.75v3"/>',
  flag: '<path d="M3.25 14.25V2.25M3.25 2.75h8.5l-1.75 3 1.75 3h-8.5"/>',
  bolt: '<path d="M9 1.75 3.5 9h4l-1 5.25L12.5 7h-4z"/>',
  activity: '<path d="M1.5 8.5h2.75l1.75-4 3 7.5 1.75-3.5h3.75"/>',

  // appearance
  sun: '<circle cx="8" cy="8" r="2.75"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.05 1.05M11.55 11.55l1.05 1.05M3.4 12.6l1.05-1.05M11.55 4.45l1.05-1.05"/>',
  moon: '<path d="M13.25 9.6A5.75 5.75 0 0 1 6.4 2.75a5.75 5.75 0 1 0 6.85 6.85z"/>',
  display: '<rect x="1.75" y="2.5" width="12.5" height="8.75" rx="1.5"/><path d="M5.5 13.75h5M8 11.25v2.5"/>',
  palette: '<path d="M8 1.75a6.25 6.25 0 1 0 0 12.5c.9 0 1.3-.6 1.3-1.15 0-.7-.6-1-.6-1.7 0-.62.5-1.15 1.15-1.15h1.45a2.95 2.95 0 0 0 2.95-2.95C14.25 4.2 11.45 1.75 8 1.75z"/><circle cx="5" cy="7.25" r=".85" fill="currentColor" stroke="none"/><circle cx="7.3" cy="4.75" r=".85" fill="currentColor" stroke="none"/><circle cx="10.4" cy="5.2" r=".85" fill="currentColor" stroke="none"/>',

  // records and places
  globe: '<circle cx="8" cy="8" r="6.25"/><ellipse cx="8" cy="8" rx="2.6" ry="6.25"/><path d="M1.75 8h12.5"/>',
  bubble: '<path d="M3 3.25h10A1.5 1.5 0 0 1 14.5 4.75v5.5A1.5 1.5 0 0 1 13 11.75H8.25L5 14.25v-2.5H3a1.5 1.5 0 0 1-1.5-1.5v-5.5A1.5 1.5 0 0 1 3 3.25z"/>',
  claim: '<path d="M4 1.75h5.25L12.25 4.75V14.25H4z"/><path d="M9.25 1.75v3h3"/><path d="m6 9.6 1.4 1.4L10.1 8.3"/>',
  paper: '<path d="M4 1.75h5.25L12.25 4.75V14.25H4z"/><path d="M9.25 1.75v3h3M6 8.5h4M6 10.9h4"/>',
  doc: '<rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2"/><path d="M5 5.5h6M5 8h6M5 10.5h3.5"/>',
  signal: '<circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/><path d="M5.4 5.4a3.7 3.7 0 0 0 0 5.2M10.6 5.4a3.7 3.7 0 0 1 0 5.2M3.3 3.3a6.6 6.6 0 0 0 0 9.4M12.7 3.3a6.6 6.6 0 0 1 0 9.4"/>',
  bridge: '<path d="M1.5 12c1.6-5.2 11.4-5.2 13 0"/><path d="M1.5 12h13M4.6 9.3V12M8 8.1V12M11.4 9.3V12"/>',
  map: '<path d="M1.75 3.75 5.5 2.25l5 1.5 3.75-1.5v10l-3.75 1.5-5-1.5-3.75 1.5z"/><path d="M5.5 2.25v10M10.5 3.75v10"/>',
  layers: '<path d="M8 2 14.5 5.25 8 8.5 1.5 5.25z"/><path d="m1.5 8 6.5 3.25L14.5 8M1.5 10.75 8 14l6.5-3.25"/>',
  chart: '<path d="M2.5 13.5h11"/><path d="M4.5 11V8M8 11V4.5M11.5 11V7"/>',
  table: '<rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.75"/><path d="M2.25 6.25h11.5M2.25 9.75h11.5M6.25 6.25v7"/>',
  database: '<ellipse cx="8" cy="3.75" rx="5" ry="1.75"/><path d="M3 3.75v8.5c0 .97 2.24 1.75 5 1.75s5-.78 5-1.75v-8.5M3 8c0 .97 2.24 1.75 5 1.75S13 8.97 13 8"/>',
  flask: '<path d="M6.25 1.75h3.5M6.75 1.75v4L3 12.4a1.25 1.25 0 0 0 1.1 1.85h7.8A1.25 1.25 0 0 0 13 12.4L9.25 5.75v-4"/><path d="M4.6 9.75h6.8"/>',
  binoculars: '<circle cx="4.5" cy="10.5" r="2.75"/><circle cx="11.5" cy="10.5" r="2.75"/><path d="M7.25 10.5h1.5M2.9 8.3 4.25 3.5h2.25l.5 4.6M13.1 8.3 11.75 3.5H9.5L9 8.1"/>',
  wrench: '<path d="M10.2 2.1a3.5 3.5 0 0 0-3.9 4.6L2.4 10.6a1.4 1.4 0 0 0 2 2l3.9-3.9a3.5 3.5 0 0 0 4.6-3.9l-2 2-1.8-.3-.3-1.8z"/>',
  cap: '<path d="M1.5 6 8 3l6.5 3L8 9z"/><path d="M4.25 7.6v3.15c0 .9 1.7 1.75 3.75 1.75s3.75-.85 3.75-1.75V7.6M14.5 6v3.5"/>',
  quill: '<path d="M13.25 2.25c-4.1.4-7.6 3.6-8.4 7.9L4 13.75l3.6-.85c4.3-.8 7.5-4.3 7.9-8.4z"/><path d="M4 13.75 8.25 9.5"/>',
  route: '<circle cx="3.5" cy="12.5" r="1.75"/><circle cx="12.5" cy="3.5" r="1.75"/><path d="M5.25 12.5h4a2.25 2.25 0 0 0 0-4.5h-2.5a2.25 2.25 0 0 1 0-4.5h4"/>',
  bulb: '<path d="M5.9 10.75c0-1.3-2.15-2.4-2.15-5A4.25 4.25 0 0 1 12.25 5.75c0 2.6-2.15 3.7-2.15 5z"/><path d="M6 12.75h4M6.75 14.5h2.5"/>',
  building: '<path d="M2.75 14V3.25c0-.41.34-.75.75-.75h5.5c.41 0 .75.34.75.75V14M9.75 6.5h3a.75.75 0 0 1 .75.75V14M1.75 14h12.5"/><path d="M5 5h2M5 7.5h2M5 10h2"/>',
  radar: '<circle cx="8" cy="8" r="6.25"/><circle cx="8" cy="8" r="3"/><path d="M8 8 12.4 3.6"/>',

  // people and desk
  agent: '<rect x="2.75" y="4.5" width="10.5" height="8.75" rx="2.5"/><path d="M8 4.5V2.25M5.75 8.25v1M10.25 8.25v1M1 8.5v2M15 8.5v2"/>',
  person: '<circle cx="8" cy="5.25" r="2.75"/><path d="M2.75 14c.6-2.6 2.75-4.25 5.25-4.25s4.65 1.65 5.25 4.25"/>',
  people: '<circle cx="6" cy="5.5" r="2.5"/><path d="M1.5 13.75c.5-2.4 2.3-3.75 4.5-3.75s4 1.35 4.5 3.75"/><path d="M10.25 3.25a2.5 2.5 0 0 1 0 4.5M12 10.25c1.35.5 2.25 1.75 2.5 3.5"/>',
  tray: '<path d="M1.75 9.25 3.4 3.6A1.25 1.25 0 0 1 4.6 2.75h6.8a1.25 1.25 0 0 1 1.2.85l1.65 5.65v3.5a1.25 1.25 0 0 1-1.25 1.25H3a1.25 1.25 0 0 1-1.25-1.25z"/><path d="M1.75 9.25H5.5l.75 1.5h3.5l.75-1.5h3.75"/>',
  ticket: '<path d="M2 4.5A1.25 1.25 0 0 1 3.25 3.25h9.5A1.25 1.25 0 0 1 14 4.5v1.75a1.75 1.75 0 0 0 0 3.5v1.75a1.25 1.25 0 0 1-1.25 1.25h-9.5A1.25 1.25 0 0 1 2 11.5V9.75a1.75 1.75 0 0 0 0-3.5z"/><path d="M10 4.75v1M10 7.5v1M10 10.25v1"/>',
  key: '<circle cx="5.25" cy="10.75" r="2.75"/><path d="m7.2 8.8 6.05-6.05M11 5l1.75 1.75M9.5 6.5l1.25 1.25"/>',
  dollar: '<circle cx="8" cy="8" r="6.25"/><path d="M10 5.75c-.4-.6-1.1-1-2-1-1.2 0-2 .65-2 1.5 0 2 4 1 4 3 0 .9-.9 1.5-2 1.5-.9 0-1.6-.4-2-1M8 3.75v1M8 11.25v1"/>',
  grid: '<rect x="2.25" y="2.25" width="4.75" height="4.75" rx="1"/><rect x="9" y="2.25" width="4.75" height="4.75" rx="1"/><rect x="2.25" y="9" width="4.75" height="4.75" rx="1"/><rect x="9" y="9" width="4.75" height="4.75" rx="1"/>',
  list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.75" cy="4" r=".8" fill="currentColor" stroke="none"/><circle cx="2.75" cy="8" r=".8" fill="currentColor" stroke="none"/><circle cx="2.75" cy="12" r=".8" fill="currentColor" stroke="none"/>',
} as const;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export function Icon({
  name, size, className, label,
}: {
  name: IconName;
  size?: 12 | 14 | 16 | 20;
  className?: string;
  // A meaningful icon with no visible text beside it gets a label; a
  // decorative one (the usual case) stays hidden from screen readers.
  label?: string;
}) {
  const cls = ['icon', size && size !== 16 ? `icon--${size}` : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <svg
      className={cls}
      viewBox="0 0 16 16"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}
