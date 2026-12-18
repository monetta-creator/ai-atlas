// Display metadata the shell adds to lib/nav.ts (the one tree): a kit icon per
// group and desk leaf, and the short sidebar label for groups whose full name
// repeats a word ("Report Portal" -> "Reports"). The tree's own labels stay
// the page names in the pathway and page titles.
import type { IconName } from '@/components/ui/icons';

export const GROUP_ICON: Record<string, IconName> = {
  home: 'bubble',
  portals: 'layers',
  signals: 'signal',
  newsletters: 'doc',
  savant: 'quill',
  map: 'map',
  reports: 'chart',
  datasets: 'database',
  research: 'flask',
  scout: 'binoculars',
  tooling: 'wrench',
  education: 'cap',
  about: 'info',
  desk: 'tray',
};

export const GROUP_SHORT: Record<string, string> = {
  signals: 'Signals',
  reports: 'Reports',
  datasets: 'Data',
  research: 'Research',
  tooling: 'Tooling',
};

export const LEAF_ICON: Record<string, IconName> = {
  '/agent': 'agent',
  '/tickets': 'ticket',
  '/access': 'key',
  '/newsletters/people': 'envelope',
  '/costs': 'dollar',
  '/kit': 'palette',
};
