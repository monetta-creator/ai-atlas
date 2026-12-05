// Tests for lib/accounts/core.ts (sign-in accounts, the pure half) and the
// password blocklist. Pure, no DB. Run: node scripts/test-accounts.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  deriveKey, KEY_LABELS, base32Encode, base32Decode, safeEqual, normalizeEmail, safeNext,
  hashPassword, verifyPassword, dummyPasswordHash, checkPasswordPolicy, normalizePassword, PASSWORD_MIN, PASSWORD_MAX, PASSWORD_INPUT_MAX,
  hotp, totpAt, totpStep, verifyTotp, newTotpSecret, otpauthUri, formatSetupKey, TOTP,
  sealSecret, openSecret, newToken, isTokenShape,
  newRecoveryCodes, normalizeRecoveryCode, hashRecoveryCode, RECOVERY,
  createPowChallenge, verifyPow, solvePow, parsePowSolution, encodePowSolution,
  signPending, verifyPending, passwordVersion,
  sessionState, isLocked, LOCK, envNumber,
} from '../lib/accounts/core.ts';
import { BLOCKLIST_DATA } from '../lib/accounts/blocklist-data.ts';

let pass = 0; let fail = 0;
const pending = [];
function check(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      pending.push(r.then(() => { pass += 1; console.log(`  ok  ${name}`); }, (e) => { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }));
      return;
    }
    pass += 1; console.log(`  ok  ${name}`);
  } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

const SECRET = 'x'.repeat(40);

// ---------------------------------------------------------------- keys + encoding
check('deriveKey: 32 bytes, distinct per label, fails closed on a short or missing secret', () => {
  const a = deriveKey(SECRET, KEY_LABELS.totp);
  const b = deriveKey(SECRET, KEY_LABELS.pow);
  assert.equal(a.length, 32);
  assert.notDeepEqual(a, b);
  assert.deepEqual(a, deriveKey(SECRET, KEY_LABELS.totp));
  assert.throws(() => deriveKey('short', KEY_LABELS.totp));
  assert.throws(() => deriveKey(undefined, KEY_LABELS.totp));
});

check('base32: RFC 4648 section 10 vectors (unpadded) and round trip', () => {
  const v = { '': '', f: 'MY', fo: 'MZXQ', foo: 'MZXW6', foob: 'MZXW6YQ', fooba: 'MZXW6YTB', foobar: 'MZXW6YTBOI' };
  for (const [plain, enc] of Object.entries(v)) {
    assert.equal(base32Encode(Buffer.from(plain)), enc);
    assert.equal(base32Decode(enc).toString(), plain);
  }
  const r = crypto.randomBytes(20);
  assert.deepEqual(base32Decode(base32Encode(r)), r);
  assert.deepEqual(base32Decode(base32Encode(r).toLowerCase()), r);
  assert.throws(() => base32Decode('MZ1W'));
});

check('safeEqual: equal, unequal, different lengths', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
});

check('normalizeEmail: lowercases and trims; refuses junk', () => {
  assert.equal(normalizeEmail('  Jane.Doe@Example.COM '), 'jane.doe@example.com');
  for (const bad of ['', 'nope', 'a@b', 'a b@c.de', null, 42, `${'a'.repeat(250)}@x.com`]) assert.equal(normalizeEmail(bad), null);
});

check('safeNext: same-origin paths only, never back into sign-in', () => {
  assert.equal(safeNext('/ask?q=1'), '/ask?q=1');
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', '/login', '/login/verify', '/account/setup', 'ask', '', null, '/x\n']) {
    assert.equal(safeNext(bad), '/', String(bad));
  }
});

// ---------------------------------------------------------------- passwords
check('hashPassword/verifyPassword: verifies, rejects a wrong password, format carries the cost', async () => {
  const h = await hashPassword('correct horse battery staple');
  assert.match(h, /^scrypt\$17\$8\$1\$/);
  assert.deepEqual(await verifyPassword('correct horse battery staple', h), { ok: true, needsRehash: false });
  assert.equal((await verifyPassword('correct horse battery stapl', h)).ok, false);
  assert.equal((await verifyPassword('Correct horse battery staple', h)).ok, false, 'no case folding');
  assert.equal((await verifyPassword('correct horse battery staple ', h)).ok, false, 'no trimming');
  assert.equal((await verifyPassword('x', 'garbage')).ok, false);
  assert.equal((await verifyPassword('x', 'scrypt$40$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=')).ok, false, 'absurd cost refused');
});

check('hashPassword: salted (two hashes differ), NFKC-normalized (composed and decomposed forms verify)', async () => {
  const a = await hashPassword('café au lait please');
  const b = await hashPassword('café au lait please');
  assert.notEqual(a, b);
  assert.equal((await verifyPassword('café au lait please', a)).ok, true);
});

check('verifyPassword: weaker stored cost asks for a rehash', async () => {
  const weak = await hashPassword('another long passphrase', undefined, { log2N: 14, r: 8, p: 1, keyLen: 32, saltLen: 16 });
  assert.deepEqual(await verifyPassword('another long passphrase', weak), { ok: true, needsRehash: true });
});

check('verifyPassword: oversized input is refused before normalizing or hashing (fast, no scrypt)', async () => {
  const h = await hashPassword('a real passphrase here');
  const t0 = Date.now();
  assert.deepEqual(await verifyPassword('x'.repeat(500_000), h), { ok: false, needsRehash: false });
  assert.deepEqual(await verifyPassword('x'.repeat(PASSWORD_INPUT_MAX + 1), h), { ok: false, needsRehash: false });
  assert.ok(Date.now() - t0 < 50, 'no scrypt was run');
  await assert.rejects(hashPassword('x'.repeat(PASSWORD_INPUT_MAX + 1)));
});

check('verifyPassword: a stored hash with an out-of-bounds cost is refused without hashing (no memory blowup)', async () => {
  const salt = Buffer.alloc(16).toString('base64');
  const key = Buffer.alloc(32).toString('base64');
  for (const [n, r] of [[20, 32], [19, 8], [18, 32], [9, 8]]) {
    const t0 = Date.now();
    assert.equal((await verifyPassword('anything', ['scrypt', n, r, 1, salt, key].join('$'))).ok, false, `${n}/${r}`);
    assert.ok(Date.now() - t0 < 50, `${n}/${r} refused before hashing`);
  }
});

check('normalizePassword: NFKC on set and verify alike (ligature and fullwidth forms verify)', async () => {
  const h = await hashPassword('fine lantern 2026 ok');
  const ligature = String.fromCodePoint(0xfb01) + 'ne lantern 2026 ok';
  const fullwidth = 'fine lantern ' + [0xff12, 0xff10, 0xff12, 0xff16].map((c) => String.fromCodePoint(c)).join('') + ' ok';
  assert.equal((await verifyPassword(ligature, h)).ok, true, 'ligature fi');
  assert.equal((await verifyPassword(fullwidth, h)).ok, true, 'fullwidth digits');
});

check('dummyPasswordHash: a real scrypt hash that no input matches', async () => {
  const d = await dummyPasswordHash();
  assert.match(d, /^scrypt\$17\$/);
  assert.equal((await verifyPassword('', d)).ok, false);
});

const isCommon = (lowered) => lowered === 'qwertyuiop123';
check('checkPasswordPolicy: length bounds counted in code points', () => {
  assert.equal(checkPasswordPolicy('a1b2c3d4e5f', { isCommon }).ok, false);
  assert.equal(checkPasswordPolicy('lantern copper violet', { isCommon }).ok, true);
  assert.equal(checkPasswordPolicy('\u{1F600}'.repeat(PASSWORD_MIN), { isCommon }).ok, false, 'two distinct chars or fewer');
  assert.equal(checkPasswordPolicy('\u{1F600}\u{1F601}\u{1F602}'.repeat(4), { isCommon }).ok, true, '12 emoji code points pass');
  assert.equal(checkPasswordPolicy('ab'.repeat(PASSWORD_MAX), { isCommon }).ok, false);
  assert.equal(checkPasswordPolicy(`${'abc'.repeat(21)}x`, { isCommon }).ok, true, '64 chars allowed (ASVS 6.2.9)');
});

check('checkPasswordPolicy: blocklist, repeated characters, context words; no composition rules', () => {
  assert.equal(checkPasswordPolicy('QwertyUIOP123', { isCommon }).ok, false, 'blocklist is case-insensitive');
  assert.equal(checkPasswordPolicy('aaaaaaaaaaaaaaaa', { isCommon }).ok, false);
  assert.equal(checkPasswordPolicy('theaiatlas2026!', { isCommon }).ok, false, 'site name');
  assert.equal(checkPasswordPolicy('janedoe12345', { isCommon, email: 'jane.doe@example.com' }).ok, false, 'email local part');
  assert.equal(checkPasswordPolicy('Montgomery!!2026', { isCommon, name: 'Ann Montgomery' }).ok, false, 'name part');
  assert.equal(checkPasswordPolicy('montgomery river lamp', { isCommon, name: 'Ann Montgomery' }).ok, true, 'name plus 8+ other chars is fine');
  assert.equal(checkPasswordPolicy('all lowercase words here', { isCommon }).ok, true, 'no composition rules');
  const r = checkPasswordPolicy('short', { isCommon });
  assert.equal(r.ok, false);
  assert.match(r.reason, /at least 12 characters/, 'gives the reason and guidance');
  assert.equal(normalizePassword('ﬁne'), 'fine', 'NFKC');
});

check('blocklist data: sorted, lowercased, 12+ chars, sizeable, contains known breach entries', () => {
  const rows = BLOCKLIST_DATA.split('\n');
  assert.ok(rows.length > 50_000, `rows ${rows.length}`);
  assert.ok(rows.every((r) => r.length >= 12 && r === r.toLowerCase()));
  for (const known of ['q1w2e3r4t5y6', '1qaz2wsx3edc', 'qwertyuiop123']) assert.ok(rows.includes(known), known);
});

// ---------------------------------------------------------------- TOTP
// RFC 6238 Appendix B, SHA-1 rows. Seed is ASCII "12345678901234567890".
const RFC_SEED = Buffer.from('12345678901234567890', 'ascii');
const RFC_VECTORS = [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']];
check('hotp/totp: RFC 6238 Appendix B SHA-1 vectors (8 digits) and their 6-digit truncation', () => {
  for (const [t, code] of RFC_VECTORS) {
    assert.equal(hotp(RFC_SEED, Math.floor(t / 30), 8), code, `t=${t}`);
    assert.equal(totpAt(RFC_SEED, t * 1000), code.slice(2), `6-digit t=${t}`);
  }
});

check('hotp: RFC 4226 Appendix D vectors', () => {
  const want = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  want.forEach((c, i) => assert.equal(hotp(RFC_SEED, i), c));
});

check('verifyTotp: accepts current and +/-1 step, rejects +/-2, returns the step', () => {
  const t = 1_700_000_000_000;
  const s = totpStep(t);
  for (const d of [-1, 0, 1]) {
    const r = verifyTotp(RFC_SEED, hotp(RFC_SEED, s + d), t, null);
    assert.deepEqual(r, { ok: true, step: s + d });
  }
  for (const d of [-2, 2]) assert.equal(verifyTotp(RFC_SEED, hotp(RFC_SEED, s + d), t, null).ok, false);
});

check('verifyTotp: a code is usable once (replay guard on lastStep)', () => {
  const t = 1_700_000_000_000;
  const s = totpStep(t);
  const code = hotp(RFC_SEED, s);
  const first = verifyTotp(RFC_SEED, code, t, null);
  assert.equal(first.ok, true);
  assert.equal(verifyTotp(RFC_SEED, code, t, first.step).ok, false, 'same step again');
  assert.equal(verifyTotp(RFC_SEED, hotp(RFC_SEED, s - 1), t, first.step).ok, false, 'an older step after a newer one');
  assert.equal(verifyTotp(RFC_SEED, hotp(RFC_SEED, s + 1), t, first.step).ok, true, 'the next step still works');
});

check('verifyTotp: shape checks (spaces allowed, non-digits and wrong length refused)', () => {
  const t = 1_700_000_000_000;
  const code = totpAt(RFC_SEED, t);
  assert.equal(verifyTotp(RFC_SEED, `${code.slice(0, 3)} ${code.slice(3)}`, t, null).ok, true);
  for (const bad of ['', '12345', '1234567', 'abcdef', null, 123456]) assert.equal(verifyTotp(RFC_SEED, bad, t, null).ok, false);
});

check('newTotpSecret/otpauthUri/formatSetupKey: 160-bit seed, standard URI, grouped key', () => {
  const s = newTotpSecret();
  assert.equal(s.length, TOTP.secretBytes);
  const uri = otpauthUri({ secret: s, account: 'jane@example.com', issuer: 'The AI Atlas' });
  assert.match(uri, /^otpauth:\/\/totp\/The%20AI%20Atlas%3Ajane%40example\.com\?secret=[A-Z2-7]{32}&issuer=The\+AI\+Atlas&algorithm=SHA1&digits=6&period=30$/);
  assert.match(formatSetupKey(s), /^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/);
});

// ---------------------------------------------------------------- sealing
check('sealSecret/openSecret: round trip; tamper, wrong key, wrong row all fail', () => {
  const key = deriveKey(SECRET, KEY_LABELS.totp);
  const sealed = sealSecret(key, RFC_SEED, 'acct-1');
  assert.match(sealed, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(openSecret(key, sealed, 'acct-1'), RFC_SEED);
  assert.notEqual(sealSecret(key, RFC_SEED, 'acct-1'), sealed, 'fresh IV each time');
  const parts = sealed.split('.');
  const flipped = Buffer.from(parts[3], 'base64url'); flipped[0] ^= 1;
  assert.throws(() => openSecret(key, [parts[0], parts[1], parts[2], flipped.toString('base64url')].join('.'), 'acct-1'));
  assert.throws(() => openSecret(deriveKey('y'.repeat(40), KEY_LABELS.totp), sealed, 'acct-1'));
  assert.throws(() => openSecret(key, sealed, 'acct-2'));
  assert.throws(() => openSecret(key, 'v2.a.b.c', 'acct-1'));
});

// ---------------------------------------------------------------- tokens + recovery codes
check('newToken: 43-char base64url (256 bits), shape check', () => {
  const t = newToken();
  assert.equal(isTokenShape(t), true);
  assert.notEqual(t, newToken());
  for (const bad of ['', 'x'.repeat(42), `${'x'.repeat(42)}!`, null]) assert.equal(isTokenShape(bad), false);
});

check('recovery codes: ten 5x5 groups, normalize tolerant of case/dashes/spaces, hash stable', () => {
  const codes = newRecoveryCodes();
  assert.equal(codes.length, RECOVERY.count);
  assert.equal(new Set(codes).size, codes.length);
  for (const c of codes) assert.match(c, /^[a-z2-7]{5}(-[a-z2-7]{5}){4}$/);
  const n = normalizeRecoveryCode(` ${codes[0].toUpperCase().replace(/-/g, ' ')} `);
  assert.equal(n, codes[0].replace(/-/g, ''));
  assert.equal(hashRecoveryCode(n), hashRecoveryCode(normalizeRecoveryCode(codes[0])));
  for (const bad of ['', 'abc', `${'a'.repeat(24)}1`, null]) assert.equal(normalizeRecoveryCode(bad), null);
});

// ---------------------------------------------------------------- proof of work
check('pow: a solved challenge verifies once encoded and parsed', () => {
  const key = deriveKey(SECRET, KEY_LABELS.pow);
  const ch = createPowChallenge(key, { maxNumber: 2000 });
  const sol = solvePow(ch);
  assert.ok(sol);
  const parsed = parsePowSolution(encodePowSolution(sol));
  const r = verifyPow(key, parsed, Date.now(), 2000);
  assert.equal(r.ok, true);
  assert.equal(r.challenge, ch.challenge);
});

check('pow: expired, wrong number, forged signature, other key, out-of-range number, junk all fail', () => {
  const key = deriveKey(SECRET, KEY_LABELS.pow);
  const now = 1_700_000_000_000;
  const ch = createPowChallenge(key, { maxNumber: 500, nowMs: now, ttlMs: 60_000 });
  const sol = solvePow(ch);
  assert.equal(verifyPow(key, sol, now + 61_000, 500).reason, 'expired');
  assert.equal(verifyPow(key, { ...sol, number: (sol.number + 1) % 501 }, now, 500).ok, false);
  assert.equal(verifyPow(key, { ...sol, signature: '0'.repeat(64) }, now, 500).reason, 'signature');
  assert.equal(verifyPow(deriveKey(SECRET, KEY_LABELS.pending), sol, now, 500).reason, 'signature', 'key separation');
  assert.equal(verifyPow(key, { ...sol, number: 501 }, now, 500).ok, false);
  assert.equal(verifyPow(key, { ...sol, salt: `${sol.salt}x` }, now, 500).reason, 'malformed');
  assert.equal(verifyPow(key, null, now).reason, 'malformed');
  assert.equal(parsePowSolution('not base64 json'), null);
  assert.equal(parsePowSolution('x'.repeat(700)), null);
});

check('pow: a forged challenge for a chosen number fails without the server key', () => {
  const key = deriveKey(SECRET, KEY_LABELS.pow);
  const salt = `${'a'.repeat(24)}?expires=${Math.floor(Date.now() / 1000) + 600}`;
  const challenge = crypto.createHash('sha256').update(`${salt}0`).digest('hex');
  const forged = { algorithm: 'SHA-256', challenge, salt, number: 0, signature: crypto.createHmac('sha256', 'guess').update(challenge).digest('hex') };
  assert.equal(verifyPow(key, forged, Date.now()).ok, false);
});

// ---------------------------------------------------------------- the pending second step
check('pending token: verifies until expiry; tamper and key separation fail', () => {
  const key = deriveKey(SECRET, KEY_LABELS.pending);
  const now = 1_700_000_000_000;
  const p = { accountId: '11111111-2222-3333-4444-555555555555', expSec: Math.floor(now / 1000) + 300, pwv: passwordVersion('scrypt$x'), nonce: newToken() };
  const tok = signPending(key, p);
  assert.deepEqual(verifyPending(key, tok, now), p);
  assert.equal(verifyPending(key, tok, now + 301_000), null, 'expired');
  assert.equal(verifyPending(key, tok.replace('11111111', '11111112'), now), null, 'other account');
  assert.equal(verifyPending(deriveKey(SECRET, KEY_LABELS.pow), tok, now), null, 'other key');
  assert.equal(verifyPending(key, `${tok}x`, now), null);
  assert.notEqual(passwordVersion('scrypt$a'), passwordVersion('scrypt$b'));
});

// ---------------------------------------------------------------- sessions + lockout
check('sessionState: revoked > expired > idle > active; idle-exempt sessions skip the idle check', () => {
  const now = 1_700_000_000_000;
  const base = { expiresAt: new Date(now + 3_600_000), lastSeenAt: new Date(now - 1000), revokedAt: null, idleExempt: false };
  assert.equal(sessionState(base, now, 60_000), 'active');
  assert.equal(sessionState({ ...base, lastSeenAt: new Date(now - 60_000) }, now, 60_000), 'idle');
  assert.equal(sessionState({ ...base, lastSeenAt: new Date(now - 60_000), idleExempt: true }, now, 60_000), 'active');
  assert.equal(sessionState({ ...base, expiresAt: new Date(now) }, now, 60_000), 'expired');
  assert.equal(sessionState({ ...base, revokedAt: new Date(now - 5) }, now, 60_000), 'revoked');
});

check('isLocked: per-account and per-address thresholds', () => {
  assert.equal(isLocked(LOCK.max - 1, 0), false);
  assert.equal(isLocked(LOCK.max, 0), true);
  assert.equal(isLocked(0, LOCK.ipMax), true);
});

check('envNumber: in-range numbers only', () => {
  assert.equal(envNumber('30', 60, 5, 1440), 30);
  for (const bad of [undefined, '', 'x', '2', '99999']) assert.equal(envNumber(bad, 60, 5, 1440), 60);
});

await Promise.all(pending);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
