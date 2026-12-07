import { SOURCE_TYPE_LABEL, type StorySource } from '@/lib/savant/story-types';
import { dateLabel } from '@/lib/format';

// The one-line description of a source (type, publisher, date, host), shared
// by the source list and the source panel. The host is dropped when it only
// repeats the publisher ("sec.gov · sec.gov").

export function hostOf(url: string): string {
  if (url.startsWith('/')) return 'The AI Atlas';
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const bare = (s: string) => s.toLowerCase().replace(/^www\./, '').trim();

export function sourceMeta(s: StorySource, withType: boolean): string {
  const host = hostOf(s.url);
  const showHost = host && bare(host) !== bare(s.publisher ?? '');
  return [withType ? SOURCE_TYPE_LABEL[s.type] : null, s.publisher, s.date ? dateLabel(s.date) : null, showHost ? host : null]
    .filter(Boolean).join(' · ');
}
