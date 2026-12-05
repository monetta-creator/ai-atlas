// The common/breached password check (see scripts/build-password-blocklist.mjs
// for the sources). The ~1 MB list is a separate chunk, imported on first use
// only by the password-setting actions, and held as a Set per warm instance.

let setPromise: Promise<Set<string>> | null = null;

function load(): Promise<Set<string>> {
  setPromise ??= import('./blocklist-data').then((m) => new Set(m.BLOCKLIST_DATA.split('\n')));
  return setPromise;
}

// Returns the synchronous predicate checkPasswordPolicy() takes.
export async function commonPasswordCheck(): Promise<(lowered: string) => boolean> {
  const set = await load();
  return (lowered: string) => set.has(lowered);
}
