# Navigation, the window chrome, and page tops

Spans `lib/nav.ts`, `components/shell/*`, `components/Header.tsx`, `components/PageTop.tsx` and `app/layout.tsx`, so it lives here instead of a directory CLAUDE.md. The look is the Native design system (`docs/design-system.md`).

## The tree
- `lib/nav.ts` is the ONE navigation tree: `NAV_TREE` (Halftone, the Portals directory, every portal, Education) + `NAV_ISLAND` (About, Admin desk).
- Leaves carry `access` (public / portal / admin), badges, and `also` prefixes. A `hidden` leaf is reachable and listed nowhere (print pages, decks, `/kit` under About, and the 2026-12-06 freeze: Worldview, Calibration, Operations).
- Helpers: `groupFor`, `leafFor`, `tabsFor`, `pathwayFor`, `publicParentFor`, `portalGroups`, `canSee`, `isActiveGroup`, `isChromeless`.
- Display extras live beside it in `components/shell/nav-meta.ts`: a kit icon per group and desk leaf, short sidebar labels ("Report Portal" shows as "Reports").
- `/newsletters` is a hub that is not one of its own leaves, so it shows no tabs: its three covers are the way in. The Daily Edition's pages sit in its group; Preprint (`/research`) and Savant keep theirs. The recipients panel `/newsletters/people` is a Desk leaf. The tree's own labels stay the page names.

## The window chrome (renders ONCE)
- `app/layout.tsx` renders `<ChromeGate><Header /></ChromeGate>`; pages never render `<Header>`. `ChromeGate` hides the chrome on `isChromeless()` routes (`/login`, `/showcase`, deck stages, print digests).
- `Header` (server) reads the viewer (`getChromeViewer`) and, for admins only, the badge counts and the agent pulse, then renders `ViewerSync`, `Sidebar`, `Toolbar`, `Palette` and `JobToasts`.
- **Sidebar** (`components/shell/Sidebar.tsx`, fixed, the body is offset by `--sidebar-w`): brand + New Chat, Search (opens the palette), Halftone, the viewer's chats (from the Ask store, grouped Today / Previous 7 Days / Earlier, 8 shown, a more-menu deletes), Library (every portal the viewer can see, with the summed admin badge), Desk for admins (the Halftone Agent row opens the agent drawer, Tickets, Access, Costs, Design Kit), Help (Education, About, Report a Bug, Request a Feature), then the run indicator and the account menu (appearance, Edit Mode, Preview as Guest, Copy Share Link, Copy Showcase Link, Account, Sign Out or Sign In).
- **Toolbar** (`components/shell/Toolbar.tsx`, sticky glass bar over the content column): sidebar toggle, the section name with the page (or, on the chat, the open conversation's title), a slot pages fill with `<ToolbarPortal>` (`#toolbar-slot`; the chat puts its model picker and, on narrow windows, New Chat there), and Search. It owns the global shortcuts: ⌘K palette, ⌘\ sidebar, ⇧⌘O new chat.
- **Palette** (`components/shell/Palette.tsx`): Ask Halftone with what you typed (hands the question to the chat through `requestAsk`), your chats, every page you can open, and window actions. Arrows, Return, Esc; focus returns to where it was.
- **State** (`components/shell/shell-state.ts`): module stores read with `useSyncExternalStore`, so sidebar, toolbar, palette and the chat agree without a provider and survive client navigation: sidebar collapsed (persisted) or overlay-open, palette open, the open chat (`setActiveChat`), a pending Ask, the appearance (Auto / Light / Dark, persisted under `atlas-console`).
- **Narrow windows** (under 960px) and phones: the sidebar becomes an overlay opened from the toolbar's toggle, with a scrim; it closes on navigation.
- The layout does not re-render on client navigation, so the chrome stays current three ways: cookie-setting server actions (sign-in, sign-out, preview, edit mode) and every `revalidatePath('/', 'layout')` re-render it; the badge counts refetch per navigation from the admin-only `GET /api/nav/counts` (`lib/nav-counts-client.ts` over `lib/nav-counts-store.ts`); `ViewerSync` checks `GET /api/nav/viewer` on tab focus and refreshes when the session changed in another tab. A 401 or redirected response from the counts or agent-pulse polls refreshes once through `sessionLost` + `refreshChromeOnce` (`lib/chrome-session-client.ts`).
- The chat home (`/`) is a 100dvh shell: `body:has(> .ask-page)` becomes a flex column with the toolbar as its first flow child.

## PageTop (`components/PageTop.tsx`)
- The one page-top grammar: the pathway (only below a section's hub; the toolbar names the section) with the info button at its right edge (`PageInfo`, entry from `lib/page-info.ts`), the large title (a string or an `Editable` h1) with the page's one primary action, the section's tabs as a scope bar when the viewer sees two or more sibling leaves (badges from `getNavCounts`), and an optional status line.
- No lede: the sentence lives in the info dialog's summary. Read views pass `title={null}` so the body keeps its own h1.
- The page-info registry is split into `lib/page-info-{a,b,c}.ts` slices merged in `lib/page-info.ts`.

## Admin gating and proxy
- Admin pages call `adminGate(pathname, title)` (`lib/admin-gate.tsx`) as their first await and `return` the `AdminOnly` notice it yields for non-admins (an empty state with "Back to <public parent>" via `publicParentFor`, and Sign In).
- The four Header-less deck/print pages redirect to the public parent instead.
- `proxy.ts` is open by default: every page renders sessionless and gates itself. It only fences API routes off the allow-list (`lib/route-shapes.ts`) and rewrites malformed detail URLs to a 404.

## Tests
- `scripts/test-nav.mjs`, `scripts/test-route-shapes.mjs`, `scripts/test-nav-counts-store.mjs`, `scripts/test-home-chat.mjs`; the design tests in `docs/design-system.md`.
