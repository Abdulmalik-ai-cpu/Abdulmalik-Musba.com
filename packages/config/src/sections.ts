/**
 * Public sections of the portfolio (§9) and their launch state.
 *
 * D4 (CONFIRMED): Talks, Services, Certifications and Awards stay disabled until they are
 * built; Achievements carries awards at launch. A disabled section must never produce a
 * navigation entry or an empty page (§107).
 */
export const sectionKeys = [
  'home',
  'about',
  'education',
  'experience',
  'research',
  'projects',
  'publications',
  'skills',
  'achievements',
  'articles',
  'contact',
  'talks',
  'services',
  'certifications',
  'awards',
] as const;

export type SectionKey = (typeof sectionKeys)[number];

export interface SectionDefinition {
  key: SectionKey;
  label: string;
  path: string;
  /** Part of the MVP (§123). */
  inMvp: boolean;
  /** Enabled at launch; disabling is a product decision recorded in the Master Prompt. */
  enabled: boolean;
  /** Set once the section can render real content; used to avoid dead navigation links. */
  built: boolean;
}

export const sections: Record<SectionKey, SectionDefinition> = {
  home: { key: 'home', label: 'Home', path: '/', inMvp: true, enabled: true, built: true },
  about: { key: 'about', label: 'About', path: '/about', inMvp: true, enabled: true, built: false },
  education: {
    key: 'education',
    label: 'Education',
    path: '/education',
    inMvp: true,
    enabled: true,
    built: false,
  },
  experience: {
    key: 'experience',
    label: 'Experience',
    path: '/experience',
    inMvp: true,
    enabled: true,
    built: false,
  },
  research: {
    key: 'research',
    label: 'Research',
    path: '/research',
    inMvp: true,
    enabled: true,
    built: false,
  },
  projects: {
    key: 'projects',
    label: 'Projects',
    path: '/projects',
    inMvp: true,
    enabled: true,
    built: false,
  },
  publications: {
    key: 'publications',
    label: 'Publications',
    path: '/publications',
    inMvp: true,
    enabled: true,
    built: false,
  },
  skills: {
    key: 'skills',
    label: 'Skills',
    path: '/skills',
    inMvp: true,
    enabled: true,
    built: false,
  },
  achievements: {
    key: 'achievements',
    label: 'Achievements',
    path: '/achievements',
    inMvp: true,
    enabled: true,
    built: false,
  },
  articles: {
    key: 'articles',
    label: 'Articles',
    path: '/articles',
    inMvp: true,
    enabled: true,
    built: false,
  },
  contact: {
    key: 'contact',
    label: 'Contact',
    path: '/contact',
    inMvp: true,
    enabled: true,
    built: false,
  },
  talks: {
    key: 'talks',
    label: 'Talks',
    path: '/talks',
    inMvp: false,
    enabled: false,
    built: false,
  },
  services: {
    key: 'services',
    label: 'Services',
    path: '/services',
    inMvp: false,
    enabled: false,
    built: false,
  },
  certifications: {
    key: 'certifications',
    label: 'Certifications',
    path: '/certifications',
    inMvp: false,
    enabled: false,
    built: false,
  },
  awards: {
    key: 'awards',
    label: 'Awards',
    path: '/awards',
    inMvp: false,
    enabled: false,
    built: false,
  },
};

/** Sections that are enabled and already render real content. */
export function listNavigationSections(): SectionDefinition[] {
  return sectionKeys
    .map((key) => sections[key])
    .filter((section) => section.enabled && section.built);
}

export function isSectionEnabled(key: SectionKey): boolean {
  return sections[key].enabled;
}
