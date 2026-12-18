// Tests for the Halftone Agent's brain: transcript rendering + step parsing
// (lib/agent/chat-core.ts), memo scrubbing/validation (lib/agent/brief-core.ts),
// and the brief email render (lib/agent/email.ts). READ-ONLY, no DB needed:
// every module under test has no lib/db import anywhere in its dependency
// chain, so plain-Node type stripping loads them directly (the
// scripts/test-reports-cards.mjs discipline).
// Run: node scripts/test-agent-brain.mjs

import assert from 'node:assert/strict';
import { renderTranscript, parseStep, buildToolCatalog } from '../lib/agent/chat-core.ts';
import { scrubDashes, validateMemo, buildDeterministicMemo } from '../lib/agent/brief-core.ts';
import { renderBriefHtml } from '../lib/agent/email.ts';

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

console.log('agent brain:');

// ---------------------------------------------------------------- renderTranscript

const baseTranscriptInput = {
  steering: 'Prefer the scan queue over editorial nudges.',
  findingsDigest: [{ key: 'drafts.backlog', severity: 'warn', title: 'Draft backlog is aging' }],
  priorMessages: [{ role: 'user', text: 'what is behind today' }],
  toolResultsByStep: [{ step: 1, results: ['engine_status: scan done, pipeline running'] }],
  toolCatalog: buildToolCatalog([{ name: 'engine_status', description: 'today\'s job status', args: '(none)' }]),
  stepsLeft: 2,
  question: 'is the pipeline behind schedule',
};

check('renderTranscript: includes the latest question', () => {
  const { user } = renderTranscript(baseTranscriptInput);
  assert.ok(user.includes('is the pipeline behind schedule'));
});

check('renderTranscript: includes the tool results', () => {
  const { user } = renderTranscript(baseTranscriptInput);
  assert.ok(user.includes('TOOL RESULTS (step 1)'));
  assert.ok(user.includes('engine_status: scan done, pipeline running'));
});

check('renderTranscript: system carries the steering note and the findings digest', () => {
  const { system } = renderTranscript(baseTranscriptInput);
  assert.ok(system.includes('Prefer the scan queue over editorial nudges.'));
  assert.ok(system.includes('drafts.backlog'));
});

check('renderTranscript: prior turns render as Kevin/Agent lines', () => {
  const { user } = renderTranscript(baseTranscriptInput);
  assert.ok(user.includes('Kevin: what is behind today'));
});

// ---------------------------------------------------------------- parseStep

check('parseStep: calls defaults to an empty array when missing', () => {
  const step = parseStep({ thought: 'thinking', answer: null });
  assert.deepEqual(step.calls, []);
});

check('parseStep: answer is null when missing or blank', () => {
  assert.equal(parseStep({ thought: 't', calls: [] }).answer, null);
  assert.equal(parseStep({ thought: 't', calls: [], answer: '   ' }).answer, null);
  assert.equal(parseStep({ thought: 't', calls: [], answer: 'here it is' }).answer, 'here it is');
});

check('parseStep: refuses more than 4 calls', () => {
  const raw = {
    thought: 't',
    calls: [1, 2, 3, 4, 5, 6].map((n) => ({ tool: `tool${n}`, args: {} })),
    answer: null,
  };
  const step = parseStep(raw);
  assert.equal(step.calls.length, 4);
  assert.deepEqual(step.calls.map((c) => c.tool), ['tool1', 'tool2', 'tool3', 'tool4']);
});

check('parseStep: tolerates a malformed calls entry', () => {
  const step = parseStep({ thought: 't', calls: [null, { tool: 'ok', args: { x: 1 } }, { args: {} }], answer: null });
  assert.deepEqual(step.calls, [{ tool: 'ok', args: { x: 1 } }]);
});

// ---------------------------------------------------------------- scrubDashes

check('scrubDashes: a spaced em dash collapses to a comma', () => {
  assert.equal(scrubDashes('the scan failed — check the notes'), 'the scan failed, check the notes');
});

check('scrubDashes: a bare em dash collapses too', () => {
  assert.equal(scrubDashes('a—b'), 'a, b');
});

// ---------------------------------------------------------------- validateMemo

const openKeys = ['drafts.backlog', 'engine.failed:scan'];

check('validateMemo: drops a proposal citing an unknown finding key', () => {
  const memo = {
    headline: 'The scan failed today',
    sections: [{ title: 'Scan', body: 'It failed.' }],
    proposals: [
      { findingKey: 'drafts.backlog', text: 'Archive 19 stale drafts' },
      { findingKey: 'not.a.real.finding', text: 'Should be dropped' },
    ],
    willDo: [],
  };
  const out = validateMemo(memo, openKeys);
  assert.equal(out.proposals.length, 1);
  assert.equal(out.proposals[0].findingKey, 'drafts.backlog');
});

check('validateMemo: keeps a willDo entry with a known finding key', () => {
  const memo = {
    headline: 'ok',
    sections: [],
    proposals: [],
    willDo: [{ findingKey: 'engine.failed:scan', text: 'Resume the scan run' }],
  };
  const out = validateMemo(memo, openKeys);
  assert.equal(out.willDo.length, 1);
});

check('validateMemo: scrubs em dashes out of the headline', () => {
  const memo = { headline: 'scan failed — pipeline ok', sections: [], proposals: [], willDo: [] };
  const out = validateMemo(memo, openKeys);
  assert.ok(!out.headline.includes('—'));
  assert.equal(out.headline, 'scan failed, pipeline ok');
});

// ---------------------------------------------------------------- buildDeterministicMemo

const detFindings = [
  { key: 'engine.failed:scan', severity: 'high', title: 'The scan run failed', remedy: { tier: 'propose', label: 'Resume the scan run' } },
  { key: 'drafts.backlog', severity: 'warn', title: 'Draft backlog is aging', remedy: { tier: 'auto', label: 'Archive no-touch drafts' } },
];

check('buildDeterministicMemo: budget reason leads the headline with the open count', () => {
  const out = buildDeterministicMemo(detFindings, 'budget');
  assert.ok(out.headline.startsWith('Budget spent'));
  assert.ok(out.headline.includes('(2 open)'));
});

check('buildDeterministicMemo: model_failed reason leads the headline', () => {
  const out = buildDeterministicMemo(detFindings, 'model_failed');
  assert.ok(out.headline.startsWith('The model call failed'));
});

check('buildDeterministicMemo: proposals are propose-tier, willDo auto-tier, no remedy in neither', () => {
  const withNone = [...detFindings, { key: 'editorial.one_sided', severity: 'info', title: 'One-sided claims', remedy: null }];
  const out = buildDeterministicMemo(withNone, 'budget');
  assert.deepEqual(out.proposals, [{ findingKey: 'engine.failed:scan', text: 'Resume the scan run' }]);
  assert.deepEqual(out.willDo, [{ findingKey: 'drafts.backlog', text: 'Archive no-touch drafts' }]);
  assert.ok(!out.proposals.some((p) => p.findingKey === 'editorial.one_sided'));
  assert.ok(!out.willDo.some((p) => p.findingKey === 'editorial.one_sided'));
});

check('buildDeterministicMemo: sections bucket by severity, empty buckets produce no section', () => {
  const withInfo = [...detFindings, { key: 'editorial.one_sided', severity: 'info', title: 'One-sided claims', remedy: null }];
  const out = buildDeterministicMemo(withInfo, 'budget');
  assert.deepEqual(out.sections.map((s) => s.title), ['High', 'Needs attention', 'For the record']);
  assert.ok(out.sections[0].body.includes('The scan run failed (engine.failed:scan).'));
  assert.ok(out.sections[1].body.includes('Draft backlog is aging (drafts.backlog).'));
  assert.ok(out.sections[2].body.includes('One-sided claims (editorial.one_sided).'));
  const highOnly = buildDeterministicMemo([detFindings[0]], 'budget');
  assert.deepEqual(highOnly.sections.map((s) => s.title), ['High']);
});

check('buildDeterministicMemo: empty findings yield the nothing-open memo', () => {
  const out = buildDeterministicMemo([], 'model_failed');
  assert.equal(out.headline, 'The model call failed; nothing open right now');
  assert.deepEqual(out.sections, [{ title: 'Nothing open', body: 'No open findings right now.' }]);
  assert.deepEqual(out.proposals, []);
  assert.deepEqual(out.willDo, []);
});

// ---------------------------------------------------------------- renderBriefHtml

const memo = {
  headline: 'The scan run failed overnight',
  sections: [{ title: 'Scan', body: 'The scan run failed at 09:00 UTC.' }],
  proposals: [{ findingKey: 'engine.failed:scan', text: 'Resume the scan run' }],
  willDo: [{ findingKey: 'drafts.backlog', text: 'Archive 19 stale drafts' }],
};
const findings = [
  {
    id: 'f1', key: 'engine.failed:scan', checkKey: 'engine.failed', subject: 'scan', severity: 'high',
    title: 'The scan engine failed today', detail: 'It failed.', metric: {}, href: '/scan', remedy: null,
    state: 'open', first_seen: '2026-09-20T09:00:00Z', last_seen: '2026-09-22T09:00:00Z',
    resolved_at: null, snoozed_until: null, seen_at: null, acked_at: null, last_action_at: null,
  },
];

check('validateMemo: a headline with no words counts as missing', () => {
  assert.equal(validateMemo({ headline: '...', sections: [], proposals: [], willDo: [] }, []).headline, '');
  assert.equal(validateMemo({ headline: 'Two jobs failed', sections: [], proposals: [], willDo: [] }, []).headline, 'Two jobs failed');
});

check('renderBriefHtml: contains the headline', () => {
  const html = renderBriefHtml('2026-09-22', memo, findings);
  assert.ok(html.includes('The scan run failed overnight'));
});

check('renderBriefHtml: contains a finding title', () => {
  const html = renderBriefHtml('2026-09-22', memo, findings);
  assert.ok(html.includes('The scan engine failed today'));
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
