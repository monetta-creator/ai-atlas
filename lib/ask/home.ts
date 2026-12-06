// The chat home (2026-12-06): `/` is the chat, named Atlas. Pure and
// import-free so scripts/test-home-chat.mjs loads it with plain node.
//
// Which engine answers a turn. v2 (/api/ask/v2: the tool-calling loop, the
// decider, skills) is the default for admins and keyholders alike. The old
// engines stay reachable with ?v=1 for the two-week freeze (until 2026-12-20):
// the admin's deep loop and the portal's quick route. A /skill, an @agent or
// an enhanced turn always takes v2, because skills exist only there.

export type ChatMode = 'admin' | 'portal' | 'locked';
export type ChatEngine = 'v2' | 'deep' | 'quick';

export const ENGINE_ENDPOINT: Record<ChatEngine, string> = {
  v2: '/api/ask/v2',
  deep: '/api/ask/deep',
  quick: '/api/portal/ask',
};

// ?v=1 asks for the frozen engine. Anything else (no param, v=2, junk) is v2.
export function wantsLegacy(search: string): boolean {
  return new URLSearchParams(search).get('v') === '1';
}

// True when the turn can only run on v2: a skill or agent trigger, a turn
// that went through Enhance, or a conversation with a picked model (the
// selector exists only on v2).
export function needsV2(text: string, enhanced: boolean, pickedModel = false): boolean {
  const t = text.trimStart();
  return enhanced || pickedModel || t.startsWith('/') || t.startsWith('@');
}

export function pickEngine(mode: ChatMode, o: { legacy: boolean; needsV2: boolean }): ChatEngine | null {
  if (mode === 'locked') return null;
  if (!o.legacy || o.needsV2) return 'v2';
  return mode === 'admin' ? 'deep' : 'quick';
}

// Who the composer's autocomplete lists skills for.
export function chatAudience(mode: ChatMode): 'admin' | 'keyholder' | null {
  return mode === 'admin' ? 'admin' : mode === 'portal' ? 'keyholder' : null;
}

// The empty state's headline: time of day in US Eastern (a single-user tool
// with US colleagues, so the serverless region's clock never decides it),
// plus the signed-in person's first name when the account has one.
export function partOfDay(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}

export function firstName(name: string | null | undefined): string | null {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  // A name field holding an email or a handle is not a greeting.
  if (!first || first.includes('@') || first.length > 40) return null;
  return first;
}

export function greetingFor(hour: number, name?: string | null): string {
  const base = `Good ${partOfDay(hour)}`;
  const first = firstName(name);
  return first ? `${base}, ${first}` : base;
}

export function easternHour(now: Date): number {
  const h = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/New_York' }));
  // toLocaleString renders midnight as 24 on some runtimes.
  return Number.isFinite(h) ? h % 24 : 12;
}
