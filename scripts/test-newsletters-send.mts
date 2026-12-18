// The real send path end to end (lib/newsletters/send.ts and the admin writers)
// with a fake email service and a database transaction that is rolled back.
// Nothing is sent and nothing is kept: fetch is replaced before any module
// loads, and the app's pool is a single client inside one transaction.
// Run: npx -y tsx scripts/test-newsletters-send.mts
import { config } from 'dotenv';
config({ path: '.env.local' });
import assert from 'node:assert/strict';
import pg from 'pg';

process.env.RESEND_API_KEY = 'test-key-not-real';
process.env.NEWSLETTER_FROM = 'news@example.invalid';
process.env.APP_BASE_URL = 'https://atlas.example';

interface Sent { attachments?: unknown[]; to: string[]; subject: string; html: string; text: string; from: string; headers: Record<string, string>; key: string }
const calls: Sent[] = [];
let answer: (to: string) => { status: number; body: unknown } = () => ({ status: 200, body: { id: 'p' } });
globalThis.fetch = (async (url: string, init: RequestInit) => {
  assert.equal(String(url), 'https://api.resend.com/emails', 'no other network call is allowed');
  const b = JSON.parse(String(init.body));
  calls.push({ ...b, key: (init.headers as Record<string, string>)['Idempotency-Key'] });
  const a = answer(b.to[0]);
  return new Response(JSON.stringify(a.body), { status: a.status });
}) as typeof fetch;

const client = new pg.Client({
  host: process.env.SUPABASE_DB_HOST, port: Number(process.env.SUPABASE_DB_PORT), user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD, database: process.env.SUPABASE_DB_NAME, ssl: { rejectUnauthorized: false },
});
await client.connect();
await client.query('begin');
// withTx's begin/commit/rollback become a savepoint inside the outer one.
const NEST: Record<string, string> = { begin: 'savepoint app', commit: 'release savepoint app', rollback: 'rollback to savepoint app' };
const query = (text: string, params?: unknown[]) => client.query(NEST[text] ?? text, params as unknown[]);
(globalThis as unknown as { __atlasPool: unknown }).__atlasPool = { query, connect: async () => ({ query, release() {} }) };

const { sendNewsletterIssue, sendNewsletterTest } = await import('../lib/newsletters/send');
const m = await import('../lib/mutations/newsletters');
const d = await import('../lib/data/newsletters');
const { UNSUBSCRIBE_SLOT } = await import('../lib/newsletters/types');

let pass = 0; let fail = 0;
async function check(name: string, fn: () => Promise<void>) {
  calls.length = 0; answer = () => ({ status: 200, body: { id: 'p' } });
  await client.query('savepoint t');
  try { await fn(); pass += 1; console.log(`  ok  ${name}`); await client.query('release savepoint t'); }
  catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${(e as Error).message}`); await client.query('rollback to savepoint t'); }
}
const stamp = Date.now();
const at = (n: string) => `${n}-${stamp}@example.invalid`;
const mail = (issueKey: string) => ({ issueKey, subject: 'S', html: `<a href="${UNSUBSCRIBE_SLOT}">u</a>`, text: `u ${UNSUBSCRIBE_SLOT}` });
const add = async (n: string) => { const r = await m.addNewsletterRecipient(at(n), null, ['preprint']); assert.ok(r.added); return r.added ? r.id : ''; };

try {
  // Real subscribers must not be in play: hide them inside this transaction.
  await client.query(`update newsletter_recipients set status = 'paused' where status = 'active'`);
  let ada = ''; let bob = '';

  await check('one email per person, each with their own unsubscribe link and headers', async () => {
    ada = await add('ada'); bob = await add('bob');
    assert.deepEqual(await sendNewsletterIssue('preprint', mail('i1')), { sent: 2, failed: 0, skipped: 0, configured: true });
    // One transaction means one created_at, so the order between them is free.
    assert.deepEqual(calls.map((c) => c.to).sort(), [[at('ada')], [at('bob')]]);
    const links = calls.map((c) => /href="([^"]+)"/.exec(c.html)![1]);
    assert.notEqual(links[0], links[1]);
    assert.match(links[0], /^https:\/\/atlas\.example\/unsubscribe\/[A-Za-z0-9_-]{43}$/);
    assert.match(calls[0].headers['List-Unsubscribe'], /^<https:\/\/atlas\.example\/api\/newsletters\/unsubscribe\?t=/);
    assert.equal(calls[0].from, 'Preprint from The AI Atlas <news@example.invalid>');
    assert.ok(!calls[0].html.includes(UNSUBSCRIBE_SLOT) && !calls[0].text.includes(UNSUBSCRIBE_SLOT));
  });

  await check('the picture goes inside the message, under the name the html points at', async () => {
    const image = { cid: 'preprint', filename: 'preprint.png', type: 'image/png', base64: 'AAAA' };
    assert.equal((await sendNewsletterIssue('preprint', { ...mail('pic'), images: [image] })).sent, 2);
    assert.deepEqual(calls[0].attachments, [{ filename: 'preprint.png', content: 'AAAA', content_type: 'image/png', content_id: 'preprint' }]);
    calls.length = 0;
    await sendNewsletterIssue('preprint', mail('nopic'));
    assert.equal('attachments' in calls[0], false);
  });

  await check('running the same issue again mails no one', async () => {
    assert.deepEqual(await sendNewsletterIssue('preprint', mail('i1')), { sent: 0, failed: 0, skipped: 2, configured: true });
    assert.equal(calls.length, 0);
  });

  await check('one refused address does not stop the rest, and only it is retried next time', async () => {
    answer = (to) => (to === at('ada') ? { status: 422, body: { message: 'bad address' } } : { status: 200, body: { id: 'p' } });
    assert.deepEqual(await sendNewsletterIssue('preprint', mail('i2')), { sent: 1, failed: 1, skipped: 0, configured: true });
    answer = () => ({ status: 200, body: { id: 'p' } });
    assert.deepEqual(await sendNewsletterIssue('preprint', mail('i2')), { sent: 1, failed: 0, skipped: 1, configured: true });
    assert.deepEqual(calls.at(-1)!.to, [at('ada')]);
  });

  await check('a busy service gets one more try in the same run, under the same idempotency key', async () => {
    let n = 0;
    answer = () => (n++ === 0 ? { status: 429, body: {} } : { status: 200, body: { id: 'p' } });
    await m.setNewsletterRecipientStatus(bob, 'active', 'paused');
    assert.equal((await sendNewsletterIssue('preprint', mail('i3'))).sent, 1);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].key, calls[1].key);
    assert.ok(calls[0].key.startsWith('newsletter-'));
  });

  await check('out of time: stops before sending and claims nothing', async () => {
    const r = await sendNewsletterIssue('preprint', mail('i4'), { deadlineAt: Date.now() + 5_000 });
    assert.equal(r.sent, 0); assert.ok(r.skipped >= 1); assert.equal(calls.length, 0);
    const { rows } = await client.query(`select count(*)::int as n from newsletter_sends where issue_key = 'i4'`);
    assert.equal(rows[0].n, 0);
  });

  await check('no email key: nothing is sent or claimed', async () => {
    const key = process.env.RESEND_API_KEY; delete process.env.RESEND_API_KEY;
    try {
      assert.deepEqual(await sendNewsletterIssue('preprint', mail('i5')), { sent: 0, failed: 0, skipped: 0, configured: false });
    } finally { process.env.RESEND_API_KEY = key; }
    assert.equal(calls.length, 0);
  });

  await check('adding someone who unsubscribed reports it and leaves them off', async () => {
    const person = (await d.getNewsletterRecipient(ada))!;
    await m.unsubscribeByToken(person.token);
    const r = await m.addNewsletterRecipient(at('ada').toUpperCase(), 'Ada', ['preprint']);
    assert.ok(!r.added && r.status === 'unsubscribed' && r.unsubscribedAt);
    assert.equal((await d.getNewsletterRecipient(ada))!.status, 'unsubscribed');
    assert.equal((await sendNewsletterIssue('preprint', mail('i6'))).sent, 0);
  });

  await check('a test goes to one person, marked as a test, and never to someone who left', async () => {
    const refused = await sendNewsletterTest('preprint', mail('i7'), ada);
    assert.ok(!refused.ok); assert.equal(calls.length, 0);
    const ok = await sendNewsletterTest('preprint', mail('i7'), bob);
    assert.ok(ok.ok); assert.equal(calls[0].subject, '[Test] S');
    const row = (await d.listNewsletterSends(200)).find((s) => s.issue_key === 'i7' && s.email === at('bob'))!;
    assert.deepEqual([row.is_test, row.status], [true, 'sent']);
    const person = (await d.listNewsletterPeople()).find((p) => p.id === bob)!;
    assert.deepEqual([person.newsletters, person.last?.status], [['preprint'], 'sent']);
  });

  await check('pausing cannot undo an unsubscribe; resubscribing is its own move', async () => {
    assert.equal(await m.setNewsletterRecipientStatus(ada, 'paused', 'active'), false);
    assert.equal(await m.setNewsletterRecipientStatus(ada, 'unsubscribed', 'active'), true);
    assert.equal((await d.listNewsletterPeople()).find((p) => p.id === ada)!.unsubscribed_at, null);
  });

  await check('remove forgets the person and their deliveries', async () => {
    await m.removeNewsletterRecipient(bob);
    const { rows } = await client.query(`select (select count(*) from newsletter_sends where email = $1)::int as s, (select count(*) from newsletter_recipients where email = $1)::int as r`, [at('bob')]);
    assert.deepEqual(rows[0], { s: 0, r: 0 });
  });
} finally {
  await client.query('rollback');
  await client.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
