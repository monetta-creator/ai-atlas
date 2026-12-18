// The newsletters Atlas can email (migration 0090). Dependency-free: client
// components, plain-Node tests and the senders all load it.

export const NEWSLETTER_KEYS = ['preprint', 'edition', 'savant'] as const;
export type NewsletterKey = (typeof NEWSLETTER_KEYS)[number];

export const NEWSLETTERS: Record<NewsletterKey, { name: string; cadence: string; blurb: string }> = {
  preprint: { name: 'Preprint', cadence: 'Weekday mornings', blurb: 'About five AI papers, three bullets each.' },
  edition: { name: 'Daily Edition', cadence: 'Weekdays at midday', blurb: "The day's AI news, with links." },
  savant: { name: 'Savant', cadence: 'Friday afternoons', blurb: 'One long investigation a week.' },
};

export function isNewsletterKey(v: unknown): v is NewsletterKey {
  return typeof v === 'string' && (NEWSLETTER_KEYS as readonly string[]).includes(v);
}

// One issue rendered for email. html and text carry UNSUBSCRIBE_SLOT where the
// recipient's own link goes; the sender fills it per person.
// A picture that travels inside the message; the html points at it as cid:<cid>.
export interface MailImage { cid: string; filename: string; type: string; base64: string }

export interface NewsletterMail {
  issueKey: string; // '2026-12-18': with the newsletter, the double-send key
  subject: string;
  html: string;
  text: string;
  images?: MailImage[];
}

export const UNSUBSCRIBE_SLOT = '{{UNSUBSCRIBE_URL}}';
