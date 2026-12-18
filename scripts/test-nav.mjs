// Tests for the ONE nav tree (lib/nav.ts): groupFor, tabsFor, pathwayFor,
// publicParentFor, canSee. Pure and DB-free, so this is the whole test:
// no dotenv, no pg. Node type stripping loads the .ts module directly.
// Run: node scripts/test-nav.mjs

import assert from 'node:assert/strict';
import {
  groupFor, tabsFor, pathwayFor, publicParentFor, canSee, leafFor, isActiveGroup, isChromeless,
  railEntries, portalGroups, isPortalGroupKey, PORTAL_GROUP_KEYS,
} from '../lib/nav.ts';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
    console.log(`  ok  ${name}`);
  } catch (e) {
    fail += 1;
    console.error(`FAIL  ${name}\n      ${e.message}`);
  }
}

const guest = { admin: false, portal: false };
const holder = { admin: false, portal: true };
const admin = { admin: true, portal: false };

console.log('lib/nav:');

check("groupFor('/tooling/reports').key === 'tooling'", () => {
  assert.equal(groupFor('/tooling/reports')?.key, 'tooling');
});

check("groupFor('/ingest').key === 'map'", () => {
  assert.equal(groupFor('/ingest')?.key, 'map');
});

check("groupFor('/claim/3.3').key === 'map'", () => {
  assert.equal(groupFor('/claim/3.3')?.key, 'map');
});

check("groupFor('/agent').key === 'desk'", () => {
  assert.equal(groupFor('/agent')?.key, 'desk');
});

check("groupFor('/') is the home group", () => {
  assert.equal(groupFor('/')?.key, 'home');
});

check('tabsFor(/signals, guest) has 1 visible leaf so returns []', () => {
  assert.deepEqual(tabsFor('/signals', guest), []);
});

check('tabsFor(/signals, admin).length === 4', () => {
  assert.equal(tabsFor('/signals', admin).length, 4);
});

check('tabsFor(/tooling, guest) = Catalog + Table', () => {
  const tabs = tabsFor('/tooling', guest).map((l) => l.label);
  assert.deepEqual(tabs, ['Catalog', 'Table']);
});

check('tabsFor(/tooling, portal holder) adds Reports', () => {
  const tabs = tabsFor('/tooling', holder).map((l) => l.label);
  assert.deepEqual(tabs, ['Catalog', 'Table', 'Reports']);
});

check("pathwayFor('/signals/drafts', 'Draft queue') = Signal Board(link), Draft queue(null)", () => {
  const segs = pathwayFor('/signals/drafts', 'Draft queue');
  assert.deepEqual(segs, [
    { label: 'Signal Board', href: '/signals' },
    { label: 'Draft queue', href: null },
  ]);
});

check("pathwayFor('/tooling', 'AI Tooling Monitor') = single current segment (the hub itself)", () => {
  // On a group's own hub page, pathwayFor collapses to one segment using the
  // GROUP's label, not the caller's pageLabel (the h1 already says it).
  const segs = pathwayFor('/tooling', 'AI Tooling Monitor');
  assert.deepEqual(segs, [{ label: 'Tooling Monitor', href: null }]);
});

check("pathwayFor('/claim/3.3', 'Claim 3.3') = Claims & Theses(link), Claim 3.3(null)", () => {
  const segs = pathwayFor('/claim/3.3', 'Claim 3.3');
  assert.deepEqual(segs, [
    { label: 'Claims & Theses', href: '/map' },
    { label: 'Claim 3.3', href: null },
  ]);
});

check("groupFor('/about/data-handling').key === 'about' and the leaf is a public, listed tab", () => {
  const group = groupFor('/about/data-handling');
  assert.equal(group?.key, 'about');
  const leaf = leafFor('/about/data-handling', group);
  assert.equal(leaf?.label, 'Data handling');
  assert.equal(leaf?.access, 'public');
  const tabs = tabsFor('/about/data-handling', guest).map((l) => l.href);
  assert.ok(tabs.includes('/about/data-handling'), 'guest tabs list /about/data-handling');
  assert.ok(!tabs.includes('/about/architecture'), 'architecture stays hidden');
});

check("About's tabs are Overview, Inside Halftone, How it works, Where it fails, Data handling, Glossary, Why bespoke, in that order, and the four retired leaves are gone", () => {
  assert.equal(groupFor('/about/inside')?.key, 'about');
  const tabs = tabsFor('/about', guest).map((l) => l.href);
  assert.deepEqual(tabs, [
    '/about',
    '/about/inside',
    '/about/how-it-works',
    '/about/where-it-fails',
    '/about/data-handling',
    '/about/glossary',
    '/about/why-bespoke',
  ]);
  for (const gone of ['/about/guardrails', '/about/limitations', '/about/ingestion', '/about/retrieval']) {
    assert.ok(!tabs.includes(gone), `${gone} should no longer be a listed tab`);
  }
});

check("pathwayFor('/about/data-handling', 'Data handling') = About(link), Data handling(null)", () => {
  assert.deepEqual(pathwayFor('/about/data-handling', 'Data handling'), [
    { label: 'About', href: '/about' },
    { label: 'Data handling', href: null },
  ]);
});

check("groupFor('/access').key === 'desk' and the leaf is admin-only with the 'access' badge", () => {
  const group = groupFor('/access');
  assert.equal(group?.key, 'desk');
  const leaf = leafFor('/access', group);
  assert.equal(leaf?.label, 'Access');
  assert.equal(leaf?.access, 'admin');
  assert.equal(leaf?.badge, 'access');
  assert.ok(!tabsFor('/access', guest).some((l) => l.href === '/access'), 'guests never see the Access leaf');
  assert.ok(!tabsFor('/access', holder).some((l) => l.href === '/access'), 'keyholders never see the Access leaf');
  assert.ok(tabsFor('/access', admin).some((l) => l.href === '/access'), 'admins see the Access leaf');
});

check("publicParentFor('/access').href === '/'", () => {
  assert.equal(publicParentFor('/access').href, '/');
});

check("publicParentFor('/worldview').href === '/map'", () => {
  assert.equal(publicParentFor('/worldview').href, '/map');
});

check("publicParentFor('/agent').href === '/'", () => {
  assert.equal(publicParentFor('/agent').href, '/');
});

check('canSee matrix: public/portal/admin access x guest/portal/admin viewer', () => {
  assert.equal(canSee('public', guest), true);
  assert.equal(canSee('public', holder), true);
  assert.equal(canSee('public', admin), true);
  assert.equal(canSee('portal', guest), false);
  assert.equal(canSee('portal', holder), true);
  assert.equal(canSee('portal', admin), true);
  assert.equal(canSee('admin', guest), false);
  assert.equal(canSee('admin', holder), false);
  assert.equal(canSee('admin', admin), true);
});

check('leafFor picks the longest match (/signals/drafts wins over /signals)', () => {
  const group = groupFor('/signals/drafts');
  const leaf = leafFor('/signals/drafts', group);
  assert.equal(leaf?.label, 'Drafts');
});

check("leafFor resolves /ingest to Sources via 'also'", () => {
  const group = groupFor('/ingest');
  const leaf = leafFor('/ingest', group);
  assert.equal(leaf?.label, 'Sources');
});

check('isActiveGroup: /tooling/console is active for the tooling group, not scout', () => {
  const tooling = groupFor('/tooling');
  const scout = groupFor('/scout');
  assert.equal(isActiveGroup('/tooling/console', tooling), true);
  assert.equal(isActiveGroup('/tooling/console', scout), false);
});

check('isChromeless: login, showcase, decks and print digests render without the chrome', () => {
  for (const p of ['/login', '/showcase', '/costs/deck', '/ingestion/deck', '/signals/digest', '/education/agentic-harnesses/deck', '/login/']) {
    assert.equal(isChromeless(p), true, p);
  }
  for (const p of ['/', '/ask', '/blotter', '/education/agentic-harnesses', '/costs', '/research', '/signals', '/blotter/2026-09-22/pdf-not', '/education/x/deck/extra']) {
    assert.equal(isChromeless(p), false, p);
  }
});

check("isChromeless: the intel deck stage (and its 'none' plate) render without chrome, the redirect keeps it", () => {
  assert.equal(isChromeless('/intel/deck/2026-09-23'), true);
  assert.equal(isChromeless('/intel/deck/none'), true);
  assert.equal(isChromeless('/intel/deck'), false);
});

check("groupFor('/intel/deck/2026-09-23').key === 'reports' and the leaf is portal-only", () => {
  const group = groupFor('/intel/deck/2026-09-23');
  assert.equal(group?.key, 'reports');
  const leaf = leafFor('/intel/deck/2026-09-23', group);
  assert.equal(leaf?.label, 'Intel deck');
  assert.equal(leaf?.access, 'portal');
  assert.ok(!tabsFor('/intel/deck/2026-09-23', guest).some((l) => l.href === '/intel/deck'), 'guests never see the Intel deck leaf');
  assert.ok(tabsFor('/intel/deck/2026-09-23', holder).some((l) => l.href === '/intel/deck'), 'portal holders see the Intel deck leaf');
  assert.ok(tabsFor('/intel/deck/2026-09-23', admin).some((l) => l.href === '/intel/deck'), 'admins see the Intel deck leaf');
});

check("publicParentFor('/intel/deck/2026-09-23').href === '/reports'", () => {
  assert.equal(publicParentFor('/intel/deck/2026-09-23').href, '/reports');
});

check("Savant is its own group: /savant/<week> belongs to it, tabs are Latest issue / Archive (+ Desk for admin), guests see none", () => {
  const group = groupFor('/savant/2026-09-25');
  assert.equal(group?.key, 'savant');
  assert.equal(groupFor('/savant/desk')?.key, 'savant');
  assert.deepEqual(tabsFor('/savant', guest), []);
  assert.deepEqual(tabsFor('/savant', holder).map((l) => l.label), ['Latest issue', 'Archive']);
  assert.deepEqual(tabsFor('/savant/desk', admin).map((l) => l.label), ['Latest issue', 'Archive', 'Desk']);
  assert.equal(publicParentFor('/savant/desk').href, '/savant');
  assert.ok(!tabsFor('/reports', admin).some((l) => l.href === '/savant'), 'the Report Portal no longer carries a Savant tab');
  assert.ok(!tabsFor('/blotter', admin).some((l) => l.href === '/savant/desk'), 'the Daily Edition does not carry the desk');
});

check('Newsletters is the shelf of three covers: a hub with no tabs, the Daily Edition under it, the people list on the Admin desk', () => {
  const group = groupFor('/newsletters');
  assert.equal(group?.key, 'newsletters');
  assert.equal(group?.label, 'Newsletters');
  assert.deepEqual(tabsFor('/newsletters', guest), []);
  assert.deepEqual(tabsFor('/newsletters', admin), []);
  assert.deepEqual(tabsFor('/blotter', guest).map((l) => l.label), ['Daily Edition', 'Past Editions']);
  assert.deepEqual(pathwayFor('/blotter', 'Daily Edition'), [{ label: 'Newsletters', href: '/newsletters' }, { label: 'Daily Edition', href: null }]);
  assert.equal(groupFor('/blotter/2026-12-18')?.key, 'newsletters');
  assert.equal(groupFor('/research')?.key, 'research');
  assert.equal(groupFor('/savant')?.key, 'savant');
  assert.equal(groupFor('/newsletters/people')?.key, 'desk');
  assert.equal(leafFor('/newsletters/people', groupFor('/newsletters/people'))?.access, 'admin');
});

check('the rail is Halftone (the chat home), one Portals folder holding every portal, Education; /portals is its own page', () => {
  const entries = railEntries();
  assert.deepEqual(entries.map((e) => (e.kind === 'folder' ? 'folder:' + e.key : e.group.key)), ['home', 'folder:portals', 'education']);
  const folder = entries.find((e) => e.kind === 'folder');
  assert.deepEqual(folder.groups.map((g) => g.key), [...PORTAL_GROUP_KEYS]);
  assert.equal(portalGroups().length, PORTAL_GROUP_KEYS.length, 'every portal key resolves to a group');
  assert.ok(isPortalGroupKey('savant') && !isPortalGroupKey('education') && !isPortalGroupKey('portals'));
  assert.equal(groupFor('/portals')?.key, 'portals');
  assert.deepEqual(tabsFor('/portals', admin), []);
  assert.equal(groupFor('/tooling/table')?.key, 'tooling', 'portal pages still resolve to their own group for tabs');
});

check("groupFor('/datasets/schema').key === 'datasets' and the leaf beats Catalog", () => {
  const group = groupFor('/datasets/schema');
  assert.equal(group?.key, 'datasets');
  const leaf = leafFor('/datasets/schema', group);
  assert.equal(leaf?.label, 'Schema map');
  assert.equal(leaf?.access, 'public');
});

check('tabsFor(/datasets, guest) = Catalog + Briefcase + Schema map', () => {
  const tabs = tabsFor('/datasets', guest).map((l) => l.label);
  assert.deepEqual(tabs, ['Catalog', 'Briefcase', 'Schema map']);
});

check("pathwayFor('/datasets/schema', 'Schema map') = Data Portal(link), Schema map(null)", () => {
  assert.deepEqual(pathwayFor('/datasets/schema', 'Schema map'), [
    { label: 'Data Portal', href: '/datasets' },
    { label: 'Schema map', href: null },
  ]);
});

// The chat home and the freeze (2026-12-06).
const ALL = [...(await import('../lib/nav.ts')).ALL_GROUPS];

check('the home group is the chat, labelled Halftone, at /', () => {
  const home = groupFor('/');
  assert.equal(home?.key, 'home');
  assert.equal(home?.href, '/');
  assert.equal(home?.label, 'Halftone');
  assert.equal(home?.icon, 'ask');
});

check('no group is keyed ask or links to /ask any more', () => {
  assert.ok(!ALL.some((g) => g.key === 'ask'));
  assert.ok(!ALL.some((g) => g.href === '/ask' || g.children.some((l) => l.href === '/ask')));
});

for (const href of ['/worldview', '/calibration', '/ops']) {
  check(`${href} is frozen: a hidden leaf, still resolving to its group`, () => {
    const leaf = ALL.flatMap((g) => g.children).find((l) => l.href === href);
    assert.ok(leaf, 'the leaf still exists (reachable by URL)');
    assert.equal(leaf.hidden, true);
    assert.ok(groupFor(href), 'it still has a group for its page top');
  });
  check(`${href} is in no admin tab row`, () => {
    for (const g of ALL) {
      assert.ok(!tabsFor(g.href, admin).some((l) => l.href === href), `${g.key} tabs list ${href}`);
    }
  });
}

check('the Map tabs for admin no longer list Worldview or Calibration but keep Data and Sources', () => {
  const labels = tabsFor('/map', admin).map((l) => l.label);
  assert.ok(!labels.includes('Worldview') && !labels.includes('Calibration'));
  assert.ok(labels.includes('Data') && labels.includes('Sources'));
});

check('the Admin desk hub is /access now that Operations is frozen', () => {
  const desk = ALL.find((g) => g.key === 'desk');
  assert.equal(desk?.href, '/access');
  assert.ok(tabsFor('/access', admin).some((l) => l.href === '/access'));
  assert.ok(!tabsFor('/access', admin).some((l) => l.href === '/ops'));
});

check('/lobby (frozen) belongs to no group and gets a Home parent', () => {
  assert.equal(groupFor('/lobby'), null);
  assert.equal(publicParentFor('/lobby').href, '/');
});

check('isActiveGroup marks Halftone entry only on / itself', () => {
  const home = groupFor('/');
  assert.equal(isActiveGroup('/', home), true);
  assert.equal(isActiveGroup('/lobby', home), false);
  assert.equal(isActiveGroup('/capabilities', home), false);
});

console.log(`\n${pass} passed · ${fail} failed`);
process.exit(fail ? 1 : 0);
