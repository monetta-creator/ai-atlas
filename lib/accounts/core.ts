// The pure half of sign-in accounts (docs/auth.md): password hashing, TOTP,
// secret sealing, the proof-of-work robot check, recovery codes, setup and
// session tokens, and the timing/lockout decisions. Dependency-free apart from
// node:crypto and free of extensionless imports, so scripts/test-accounts.mjs
// runs it under plain Node. Everything that touches the database, cookies or
// the request lives in lib/auth.ts, lib/accounts/server.ts and
// lib/mutations/accounts.ts.
//
// Key separation: every keyed primitive here takes a 32-byte key derived from
// AUTH_SECRET with deriveKey() under its own label, never AUTH_SECRET itself,
// so a pending-login token can never verify as a robot-check signature and an
// encryption key is never also a MAC key.

import crypto from 'node:crypto';

export type RandomBytes = (n: number) => Buffer;
const defaultRand: RandomBytes = (n) => crypto.randomBytes(n);

// ---------------------------------------------------------------- key derivation

export const KEY_LABELS = {
  totp: 'atlas/accounts/totp-seal/v1',
  pow: 'atlas/accounts/pow/v1',
  pending: 'atlas/accounts/mfa-pending/v1',
} as const;
export type KeyLabel = (typeof KEY_LABELS)[keyof typeof KEY_LABELS];

// HKDF-SHA256 over AUTH_SECRET. Fails closed on a missing or short secret,
// same rule as secret() in lib/auth.ts.
export function deriveKey(secret: string | undefined, label: KeyLabel): Buffer {
  if (!secret || secret.length < 32) throw new Error('AUTH_SECRET is required and must be at least 32 characters.');
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.from('the-ai-atlas/accounts', 'utf8'), Buffer.from(label, 'utf8'), 32));
}

// ---------------------------------------------------------------- encoding helpers

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// RFC 4648 base32, no padding.
export function base32Encode(buf: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32 character.');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function hmacHex(key: Buffer, input: string): string {
  return crypto.createHmac('sha256', key).update(input).digest('hex');
}

// Constant-time string equality. Unequal lengths compare a same-length dummy
// so the call takes the same path either way.
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) {
    crypto.timingSafeEqual(ab, Buffer.alloc(ab.length));
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------- emails, names, paths

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Lowercased and trimmed, or null when it is not a plausible address.
export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const e = input.trim().toLowerCase();
  if (e.length < 3 || e.length > 254 || !EMAIL_RE.test(e)) return null;
  return e;
}

// Same-origin path for a post-login redirect. Refuses protocol-relative and
// backslash tricks and never sends a person back into the sign-in flow.
export function safeNext(input: unknown): string {
  if (typeof input !== 'string' || input.length > 512) return '/';
  if (!input.startsWith('/') || input.startsWith('//') || input.includes('\\') || /[\u0000-\u001f]/.test(input)) return '/';
  if (input === '/login' || input.startsWith('/login/') || input.startsWith('/login?') || input.startsWith('/account/setup')) return '/';
  return input;
}

// ---------------------------------------------------------------- passwords

export const PASSWORD_MIN = 12; // code points; ASVS 6.2.1 / NIST 3.1.1.2 (MFA-backed)
export const PASSWORD_MAX = 128; // code points; ASVS 6.2.9 asks for at least 64
// OWASP Password Storage Cheat Sheet: scrypt N=2^17, r=8, p=1.
export const SCRYPT = { log2N: 17, r: 8, p: 1, keyLen: 32, saltLen: 16 } as const;

// NIST 800-63B 3.1.1.2: normalize Unicode (NFKC) before hashing so the same
// password typed on two keyboards verifies. No other transformation: no
// trimming, no case folding, no truncation (ASVS 6.2.8).
export function normalizePassword(pw: string): string {
  return pw.normalize('NFKC');
}

export function codePointLength(s: string): number {
  return Array.from(s).length;
}

function scryptAsync(pw: string, salt: Buffer, log2N: number, r: number, p: number, keyLen: number): Promise<Buffer> {
  const N = 2 ** log2N;
  // maxmem must exceed 128 * N * r bytes (128 MiB at the default), with headroom.
  const maxmem = 128 * N * r * 2;
  return new Promise((resolve, reject) => {
    crypto.scrypt(pw, salt, keyLen, { N, r, p, maxmem }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

// Raw input longer than this (UTF-16 units) is refused before any
// normalization or hashing: no valid password is this long (PASSWORD_MAX is
// 128 code points), and NFKC + scrypt on a huge string is a cheap way to make
// the server work.
export const PASSWORD_INPUT_MAX = 1024;

// Stored as scrypt$<log2N>$<r>$<p>$<salt b64>$<hash b64>, so the cost can be
// raised later and old hashes upgraded on the next successful sign-in.
export async function hashPassword(pw: string, rand: RandomBytes = defaultRand, params = SCRYPT): Promise<string> {
  if (pw.length > PASSWORD_INPUT_MAX) throw new Error('Password input too long.');
  const salt = rand(params.saltLen);
  const key = await scryptAsync(normalizePassword(pw), salt, params.log2N, params.r, params.p, params.keyLen);
  return `scrypt$${params.log2N}$${params.r}$${params.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

const HASH_RE = /^scrypt\$(\d{1,2})\$(\d{1,2})\$(\d{1,2})\$([A-Za-z0-9+/=]{8,64})\$([A-Za-z0-9+/=]{16,128})$/;

export async function verifyPassword(pw: string, stored: string, params = SCRYPT): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (typeof pw !== 'string' || pw.length > PASSWORD_INPUT_MAX) return { ok: false, needsRehash: false };
  const m = HASH_RE.exec(stored);
  if (!m) return { ok: false, needsRehash: false };
  const [log2N, r, p] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Bounds on a stored hash's cost, so a tampered row cannot make verify
  // allocate gigabytes: at most 2^18 x 16 (512 MiB of scrypt memory).
  if (log2N < 10 || log2N > 18 || r < 1 || r > 16 || p < 1 || p > 4 || 128 * 2 ** log2N * r > 512 * 1024 * 1024) {
    return { ok: false, needsRehash: false };
  }
  const salt = Buffer.from(m[4], 'base64');
  const want = Buffer.from(m[5], 'base64');
  const got = await scryptAsync(normalizePassword(pw), salt, log2N, r, p, want.length);
  const ok = got.length === want.length && crypto.timingSafeEqual(got, want);
  const needsRehash = ok && (log2N < params.log2N || r < params.r || p < params.p);
  return { ok, needsRehash };
}

// The hash an unknown email is checked against, so "no such account" costs the
// same scrypt as a wrong password (no timing oracle for account existence).
let dummyHashPromise: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(crypto.randomBytes(18).toString('base64'));
  return dummyHashPromise;
}

// The site's own words (ASVS 6.1.2 / 6.2.11): a password built around them,
// or around the person's own email or name, is refused.
export const CONTEXT_WORDS = ['atlas', 'aiatlas', 'theaiatlas', 'password', 'passw0rd', 'welcome', 'letmein', 'qwerty'];

export type PolicyResult = { ok: true } | { ok: false; reason: string };

export const PASSWORD_GUIDANCE =
  'Use at least 12 characters. A few unrelated words, or a password manager\'s generated password, works well. Any characters are allowed.';

// isCommon is injected (lib/accounts/blocklist.ts) so this stays pure.
export function checkPasswordPolicy(
  pw: string,
  ctx: { email?: string | null; name?: string | null; isCommon: (lowered: string) => boolean }
): PolicyResult {
  const n = normalizePassword(pw);
  const len = codePointLength(n);
  if (len < PASSWORD_MIN) return { ok: false, reason: `That password is too short. ${PASSWORD_GUIDANCE}` };
  if (len > PASSWORD_MAX) return { ok: false, reason: `That password is longer than ${PASSWORD_MAX} characters.` };
  const lowered = n.toLowerCase();
  if (new Set(Array.from(lowered)).size <= 2) return { ok: false, reason: `That password repeats too few characters. ${PASSWORD_GUIDANCE}` };
  if (ctx.isCommon(lowered)) return { ok: false, reason: `That password appears in lists of common or leaked passwords. ${PASSWORD_GUIDANCE}` };
  const tokens = new Set<string>(CONTEXT_WORDS);
  const local = ctx.email?.split('@')[0]?.toLowerCase() ?? '';
  if (local) {
    tokens.add(local);
    tokens.add(local.replace(/[._+-]+/g, ''));
    for (const t of local.split(/[._+-]+/)) tokens.add(t);
  }
  for (const t of (ctx.name ?? '').toLowerCase().split(/\s+/)) tokens.add(t);
  for (const t of tokens) {
    if (t.length < 4 || !lowered.includes(t)) continue;
    const rest = codePointLength(lowered.split(t).join(''));
    if (rest < 8) return { ok: false, reason: `That password is built around your name, your email, or this site's name. ${PASSWORD_GUIDANCE}` };
  }
  return { ok: true };
}

// ---------------------------------------------------------------- TOTP (RFC 6238 over RFC 4226)

export const TOTP = { stepSec: 30, digits: 6, window: 1, secretBytes: 20 } as const;

export function hotp(key: Buffer, counter: number, digits: number = TOTP.digits): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export function totpStep(nowMs: number, stepSec: number = TOTP.stepSec): number {
  return Math.floor(nowMs / 1000 / stepSec);
}

export function totpAt(key: Buffer, nowMs: number, digits: number = TOTP.digits): string {
  return hotp(key, totpStep(nowMs), digits);
}

// Accepts the current step and one either side (phone clock drift plus typing
// time; docs/auth.md records this as a deviation from ASVS 6.5.5's 30 s), and
// never a step at or before lastStep, so a code is usable once (ASVS 6.5.1,
// NIST 3.1.4.2). Returns the matched step for the caller to store.
export function verifyTotp(key: Buffer, code: unknown, nowMs: number, lastStep: number | null): { ok: true; step: number } | { ok: false } {
  if (typeof code !== 'string') return { ok: false };
  const c = code.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(c)) return { ok: false };
  const now = totpStep(nowMs);
  let matched: number | null = null;
  for (let s = now - TOTP.window; s <= now + TOTP.window; s += 1) {
    // Evaluate every candidate (no early exit) so timing does not reveal which step matched.
    const hit = safeEqual(hotp(key, s), c);
    if (hit && matched === null && (lastStep === null || s > lastStep)) matched = s;
  }
  return matched === null ? { ok: false } : { ok: true, step: matched };
}

export function newTotpSecret(rand: RandomBytes = defaultRand): Buffer {
  return rand(TOTP.secretBytes);
}

export function otpauthUri(opts: { secret: Buffer; account: string; issuer: string }): string {
  const label = encodeURIComponent(`${opts.issuer}:${opts.account}`);
  const params = new URLSearchParams({
    secret: base32Encode(opts.secret),
    issuer: opts.issuer,
    algorithm: 'SHA1',
    digits: String(TOTP.digits),
    period: String(TOTP.stepSec),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// Groups of four for people typing the key by hand.
export function formatSetupKey(secret: Buffer): string {
  return base32Encode(secret).replace(/(.{4})/g, '$1 ').trim();
}

// ---------------------------------------------------------------- sealing (AES-256-GCM)

// v1.<iv>.<tag>.<ciphertext>, base64url. aad binds the ciphertext to its row
// (the account id), so a sealed secret copied onto another account fails.
export function sealSecret(key: Buffer, plaintext: Buffer, aad: string, rand: RandomBytes = defaultRand): string {
  if (key.length !== 32) throw new Error('sealSecret needs a 32-byte key.');
  const iv = rand(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

export function openSecret(key: Buffer, sealed: string, aad: string): Buffer {
  const parts = sealed.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Unrecognized sealed secret.');
  const [, ivB, tagB, ctB] = parts;
  const iv = Buffer.from(ivB, 'base64url');
  const tag = Buffer.from(tagB, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) throw new Error('Unrecognized sealed secret.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(ctB, 'base64url')), decipher.final()]);
}

// ---------------------------------------------------------------- opaque tokens

// 256-bit tokens for sessions and setup links (ASVS 7.2.3 asks for 128+).
// Only sha256(token) is ever stored.
export function newToken(rand: RandomBytes = defaultRand): string {
  return rand(32).toString('base64url');
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function isTokenShape(t: unknown): t is string {
  return typeof t === 'string' && TOKEN_RE.test(t);
}

// ---------------------------------------------------------------- recovery codes

// 25 base32 characters = 125 bits each, so a plain SHA-256 is an acceptable
// store (ASVS 6.5.2: 112+ bits may use a standard hash).
const RC_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
export const RECOVERY = { count: 10, chars: 25, group: 5 } as const;

export function newRecoveryCodes(rand: RandomBytes = defaultRand, count: number = RECOVERY.count): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = rand(RECOVERY.chars);
    let s = '';
    for (const b of bytes) s += RC_ALPHABET[b & 31];
    out.push(s.match(new RegExp(`.{${RECOVERY.group}}`, 'g'))!.join('-'));
  }
  return out;
}

export function normalizeRecoveryCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const s = input.toLowerCase().replace(/[\s-]/g, '');
  return new RegExp(`^[a-z2-7]{${RECOVERY.chars}}$`).test(s) ? s : null;
}

export function hashRecoveryCode(normalized: string): string {
  return sha256Hex(`recovery:${normalized}`);
}

// ---------------------------------------------------------------- proof of work (the robot check)

// ALTCHA-style: the server picks a secret number n, publishes
// challenge = sha256(salt + n) with an HMAC signature, and the browser finds n
// by trying 0..maxnumber. Each sign-in attempt costs the client a fraction of
// a second of CPU and the server one hash to check. The salt carries its own
// expiry; the caller records each accepted challenge so it is used once.
export const POW = { maxNumber: 150_000, ttlMs: 10 * 60_000 } as const;

export interface PowChallenge { algorithm: 'SHA-256'; challenge: string; salt: string; maxnumber: number; signature: string }
export interface PowSolution { algorithm: string; challenge: string; salt: string; number: number; signature: string }

function randomInt(max: number, rand: RandomBytes): number {
  // Uniform in [0, max] from 32 random bits (bias is negligible at max <= 2^20).
  return rand(4).readUInt32BE(0) % (max + 1);
}

export function createPowChallenge(
  key: Buffer,
  opts: { maxNumber?: number; ttlMs?: number; nowMs?: number; rand?: RandomBytes } = {}
): PowChallenge {
  const rand = opts.rand ?? defaultRand;
  const maxnumber = opts.maxNumber ?? POW.maxNumber;
  const expires = Math.floor(((opts.nowMs ?? Date.now()) + (opts.ttlMs ?? POW.ttlMs)) / 1000);
  const salt = `${rand(12).toString('hex')}?expires=${expires}`;
  const n = randomInt(maxnumber, rand);
  const challenge = sha256Hex(`${salt}${n}`);
  return { algorithm: 'SHA-256', challenge, salt, maxnumber, signature: hmacHex(key, challenge) };
}

const POW_SALT_RE = /^[0-9a-f]{24}\?expires=(\d{10,11})$/;

export function parsePowSolution(raw: unknown): PowSolution | null {
  if (typeof raw !== 'string' || raw.length > 600) return null;
  let v: unknown;
  try {
    v = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.algorithm !== 'string' || typeof o.challenge !== 'string' || typeof o.salt !== 'string'
    || typeof o.signature !== 'string' || typeof o.number !== 'number') return null;
  return { algorithm: o.algorithm, challenge: o.challenge, salt: o.salt, number: o.number, signature: o.signature };
}

export function verifyPow(key: Buffer, sol: PowSolution | null, nowMs: number, maxNumber: number = POW.maxNumber): { ok: true; challenge: string; expiresAt: Date } | { ok: false; reason: 'malformed' | 'expired' | 'signature' | 'number' } {
  if (!sol || sol.algorithm !== 'SHA-256' || !/^[0-9a-f]{64}$/.test(sol.challenge) || !/^[0-9a-f]{64}$/.test(sol.signature)) return { ok: false, reason: 'malformed' };
  const m = POW_SALT_RE.exec(sol.salt);
  if (!m) return { ok: false, reason: 'malformed' };
  const expiresSec = Number(m[1]);
  if (expiresSec * 1000 <= nowMs) return { ok: false, reason: 'expired' };
  if (!safeEqual(hmacHex(key, sol.challenge), sol.signature)) return { ok: false, reason: 'signature' };
  if (!Number.isInteger(sol.number) || sol.number < 0 || sol.number > maxNumber) return { ok: false, reason: 'number' };
  if (!safeEqual(sha256Hex(`${sol.salt}${sol.number}`), sol.challenge)) return { ok: false, reason: 'number' };
  return { ok: true, challenge: sol.challenge, expiresAt: new Date(expiresSec * 1000) };
}

// Test and CLI helper: the browser does the same search in components/accounts/PowField.tsx.
export function solvePow(ch: PowChallenge): PowSolution | null {
  for (let n = 0; n <= ch.maxnumber; n += 1) {
    if (sha256Hex(`${ch.salt}${n}`) === ch.challenge) {
      return { algorithm: ch.algorithm, challenge: ch.challenge, salt: ch.salt, number: n, signature: ch.signature };
    }
  }
  return null;
}

export function encodePowSolution(sol: PowSolution): string {
  return Buffer.from(JSON.stringify(sol), 'utf8').toString('base64');
}

// ---------------------------------------------------------------- the pending second step

// Between the password step and the code step the browser holds
// <accountId>.<expSec>.<pwv>.<nonce>.<mac>. pwv is a fingerprint of the
// password hash at the time of the password step, so a reset or password
// change in between voids the pending step.
export const PENDING_TTL_SEC = 5 * 60;

export function passwordVersion(passwordHash: string): string {
  return sha256Hex(`pwv:${passwordHash}`).slice(0, 16);
}

export function signPending(key: Buffer, p: { accountId: string; expSec: number; pwv: string; nonce: string }): string {
  const body = `${p.accountId}.${p.expSec}.${p.pwv}.${p.nonce}`;
  return `${body}.${hmacHex(key, body)}`;
}

const PENDING_RE = /^([0-9a-f-]{36})\.(\d{10,11})\.([0-9a-f]{16})\.([A-Za-z0-9_-]{16,43})\.([0-9a-f]{64})$/;

export function verifyPending(key: Buffer, token: unknown, nowMs: number): { accountId: string; expSec: number; pwv: string; nonce: string } | null {
  if (typeof token !== 'string') return null;
  const m = PENDING_RE.exec(token);
  if (!m) return null;
  const body = `${m[1]}.${m[2]}.${m[3]}.${m[4]}`;
  if (!safeEqual(hmacHex(key, body), m[5])) return null;
  const expSec = Number(m[2]);
  if (expSec * 1000 <= nowMs) return null;
  return { accountId: m[1], expSec, pwv: m[3], nonce: m[4] };
}

// ---------------------------------------------------------------- sessions and lockout

// NIST 800-63B-4 2.2.3 (AAL2): overall timeout SHOULD be at most 24 h, idle at
// most 1 h. Both are env-tunable; docs/auth.md records the defaults.
export const SESSION = { maxHours: 24, idleMinutes: 60, touchEveryMs: 2 * 60_000, perAccount: 10 } as const;

export type SessionState = 'active' | 'idle' | 'expired' | 'revoked';

export function sessionState(
  s: { expiresAt: Date; lastSeenAt: Date; revokedAt: Date | null; idleExempt: boolean },
  nowMs: number,
  idleMs: number
): SessionState {
  if (s.revokedAt) return 'revoked';
  if (s.expiresAt.getTime() <= nowMs) return 'expired';
  if (!s.idleExempt && s.lastSeenAt.getTime() + idleMs <= nowMs) return 'idle';
  return 'active';
}

// Per account (by email, counted the same whether or not the account exists):
// LOCK.max failures inside LOCK.windowMinutes since the last success or
// unlock blocks the sign-in. Per client address: LOCK.ipMax failures in the
// same window. NIST 3.2.2 caps consecutive failures at 100; this is far
// lower and time-boxed, so a lock clears itself.
export const LOCK = { max: 5, windowMinutes: 15, ipMax: 30 } as const;

export function isLocked(accountFailures: number, ipFailures: number): boolean {
  return accountFailures >= LOCK.max || ipFailures >= LOCK.ipMax;
}

// Positive integer env value or the default (session timings, robot-check cost).
export function envNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}
