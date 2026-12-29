/**
 * Public copy lives in one place so a second language can be added without touching components
 * (§49: the architecture must not make localization impossible). Only interface language lives
 * here — every fact about the owner comes from the database.
 */
export interface EmptyStateCopy {
  heading: string;
  body: string;
}

export const publicCopy = {
  skipToContent: 'Skip to content',
  primaryNavigation: 'Primary',
  footerNavigation: 'Footer',
  footerGroups: {
    quick: 'Quick links',
    legal: 'Legal',
    contact: 'Contact',
    social: 'Elsewhere',
  },
  present: 'Present',
  backToTop: 'Back to top',

  labels: {
    published: 'Published',
    updated: 'Updated',
    readingTime: (minutes: number) => `${minutes} min read`,
    basedIn: 'Based in',
    nationality: 'Nationality',
    languages: 'Languages',
    roles: 'Roles',
    organization: 'Organisation',
    role: 'Role',
    technologies: 'Technologies',
    keywords: 'Keywords',
    authors: 'Authors',
    venue: 'Venue',
    location: 'Location',
    field: 'Field',
    level: 'Level',
    period: 'Period',
    lessonsLearned: 'Lessons learned',
    otherCategory: 'Other',
    backTo: (section: string) => `Back to ${section.toLowerCase()}`,
    home: 'Home',
    publisher: 'Publisher',
    doi: 'DOI',
    citation: 'Citation',
    publicationLinks: 'Publication links',
    externalLink: 'External link',
    document: 'Document',
    repository: 'Source code',
    liveSite: 'Live site',
    thesis: 'Thesis',
    grade: 'Result',
    evidence: 'Evidence',
    relatedProjects: 'Related projects',
    relatedResearch: 'Related research',
    relatedPublications: 'Related publications',
    researchQuestion: 'Research question',
    methodology: 'Methodology',
    outcome: 'Outcome',
    description: 'Description',
    achievements: 'Achievements',
    responsibilities: 'Responsibilities',
    proficiency: 'Proficiency',
    yearsUsed: 'Years of use',
    contact: 'Contact',
    elsewhere: 'Elsewhere',
    email: 'Email',
    kind: 'Kind',
    employmentType: 'Employment type',
    viewAll: 'View all',
    readArticle: 'Read the article',
    featured: 'Featured',
    topics: 'Tags and topics',
  },

  sections: {
    education: 'Education',
    experience: 'Experience',
    research: 'Research',
    projects: 'Projects',
    publications: 'Publications',
    skills: 'Skills',
    achievements: 'Achievements',
    writing: 'Writing',
    timeline: 'Timeline',
    about: 'About',
    biography: 'Biography',
    researchInterests: 'Research interests',
    contact: 'Contact',
    search: 'Search',
  },

  contactForm: {
    heading: 'Send a message',
    intro:
      'Use this form to contact the owner directly. Your message is stored securely and is visible only in the owner’s private admin inbox.',
    name: 'Your name',
    email: 'Your email address',
    subject: 'Subject',
    message: 'Message',
    submit: 'Send message',
    sending: 'Sending…',
    success:
      'Thank you. Your message was received. The owner will reply to the email address you provided if a response is needed.',
    invalid: 'Please check the fields and try again.',
    rateLimited: 'Too many messages have been sent from this connection. Please try again later.',
    unavailable: 'The message could not be sent right now. Please try again in a moment.',
    privacy:
      'The form stores your name, email address, subject and message so the owner can reply. It does not set analytics cookies.',
  },

  search: {
    title: 'Search',
    intro:
      'Search projects, research, publications, writing, skills and records. Only published, public content is searched.',
    fieldLabel: 'Search terms',
    placeholder: 'For example: retrieval, evaluation, PostgreSQL',
    submit: 'Search',
    tagFilter: (names: string) => `Showing content tagged ${names}`,
    clear: 'Clear',
    prompt: 'Type at least two characters to search.',
    tooShort: 'Enter at least two characters.',
    resultsFor: (query: string) => `Results for “${query}”`,
    resultCount: (count: number) => (count === 1 ? '1 result' : `${count} results`),
    noResults: {
      heading: 'No matching content',
      body: 'Nothing published matches that search. Try a broader word, or browse a section from the menu.',
    },
    unavailable: {
      heading: 'Search is unavailable',
      body: 'The content source cannot be read right now, so no results can be shown. Nothing is invented to fill the list.',
    },
    emptyRegister: {
      heading: 'Nothing published yet',
      body: 'No published record carries this tag yet.',
    },
  },

  empty: {
    about: {
      heading: 'No biography yet',
      body: 'The owner has not published a biography. Nothing is shown rather than sample text.',
    },
    education: {
      heading: 'No education records yet',
      body: 'Education appears here once the owner publishes a record. No placeholder entries are shown.',
    },
    experience: {
      heading: 'No experience records yet',
      body: 'Experience appears here once the owner publishes a record. No placeholder entries are shown.',
    },
    research: {
      heading: 'No research yet',
      body: 'Research projects appear here once the owner publishes one. No placeholder entries are shown.',
    },
    projects: {
      heading: 'No projects yet',
      body: 'Projects appear here once the owner publishes one. No placeholder entries are shown.',
    },
    publications: {
      heading: 'No publications yet',
      body: 'Publications appear here once the owner publishes one. No placeholder entries are shown.',
    },
    skills: {
      heading: 'No skills yet',
      body: 'Skills appear here once the owner publishes them. No placeholder entries are shown.',
    },
    achievements: {
      heading: 'No achievements yet',
      body: 'Achievements and awards appear here once the owner publishes one. No placeholder entries are shown.',
    },
    writing: {
      heading: 'No articles yet',
      body: 'Articles appear here once the owner publishes one. No placeholder entries are shown.',
    },
    timeline: {
      heading: 'No timeline yet',
      body: 'The timeline is built from published records. It stays empty until the owner publishes some.',
    },
    contact: {
      heading: 'No contact details published',
      body: 'The owner has not published contact details yet. Nothing is shown rather than sample contact information.',
    },
    disabled: {
      heading: 'This section is not available',
      body: 'The owner has switched this section off. It is not linked from the menu.',
    },
  },

  errors: {
    notFoundHeading: 'Page not found',
    notFoundBody: 'The page you asked for does not exist, or it is not published.',
    unavailableHeading: 'Content is temporarily unavailable',
    unavailableBody:
      'The content source cannot be read right now. Nothing is shown rather than out-of-date or placeholder content.',
    maintenanceHeading: 'Be right back',
    maintenanceBody: 'The site is being updated.',
    noIdentityHeading: 'This portfolio is not connected yet',
    noIdentityBody:
      'The website has no content source configured. Nothing is shown rather than placeholder content.',
    emptyIdentityHeading: 'No published identity yet',
    emptyIdentityBody:
      'The owner has not published their identity. This page stays empty until real details are entered; it never displays sample content.',
  },

  pageIntro: {
    education: 'Degrees, programmes and academic work, most recent first.',
    experience: 'Roles, responsibilities and the work behind them.',
    research: 'Research questions, methods and what came out of them.',
    projects: 'Selected work, with the reasoning and the outcome.',
    publications: 'Papers, chapters and other scholarly outputs.',
    skills: 'Tools and practices, grouped by discipline.',
    achievements: 'Awards and recognition, with evidence where it exists.',
    writing: 'Essays and notes, most recent first.',
    timeline: 'One timeline, assembled from every dated record.',
  },

  generated: {
    indexDescription: (siteName: string, section: string) => `${section} — ${siteName}`,
  },
} as const;

/** Enum values are stored in English; only their display form belongs to the language layer. */
export const valueLabels = {
  searchResultType: {
    PROJECT: 'Project',
    PUBLICATION: 'Publication',
    ARTICLE: 'Article',
    RESEARCH_PROJECT: 'Research project',
    EXPERIENCE: 'Experience',
    EDUCATION: 'Education',
    ACHIEVEMENT: 'Achievement',
    SKILL: 'Skill',
    PAGE: 'Page',
  },
  publicationType: {
    JOURNAL_ARTICLE: 'Journal article',
    CONFERENCE_PAPER: 'Conference paper',
    BOOK: 'Book',
    BOOK_CHAPTER: 'Book chapter',
    PREPRINT: 'Preprint',
    TECHNICAL_REPORT: 'Technical report',
    THESIS: 'Thesis',
    POSTER: 'Poster',
    DATASET: 'Dataset',
    OTHER: 'Other output',
  },
  educationLevel: {
    SECONDARY: 'Secondary',
    UNDERGRADUATE: 'Undergraduate',
    POSTGRADUATE: 'Postgraduate',
    DOCTORAL: 'Doctoral',
    POSTDOCTORAL: 'Postdoctoral',
    PROFESSIONAL: 'Professional',
    OTHER: 'Other',
  },
  employmentType: {
    FULL_TIME: 'Full time',
    PART_TIME: 'Part time',
    CONTRACT: 'Contract',
    INTERNSHIP: 'Internship',
    FREELANCE: 'Freelance',
    VOLUNTEER: 'Volunteer',
    OTHER: 'Other',
  },
  proficiency: {
    BEGINNER: 'Beginner',
    INTERMEDIATE: 'Intermediate',
    ADVANCED: 'Advanced',
    EXPERT: 'Expert',
  },
  achievementKind: {
    AWARD: 'Award',
    HONOR: 'Honour',
    RECOGNITION: 'Recognition',
    MILESTONE: 'Milestone',
    OTHER: 'Other',
  },
  externalProfile: {
    ORCID: 'ORCID',
    GOOGLE_SCHOLAR: 'Google Scholar',
    GITHUB: 'GitHub',
    LINKEDIN: 'LinkedIn',
    WEBSITE: 'Website',
    PERSONAL_DOMAIN: 'Personal site',
    REPOSITORY: 'Repository',
    OTHER: 'Profile',
  },
  timelineKind: {
    EDUCATION: 'Education',
    EXPERIENCE: 'Experience',
    RESEARCH: 'Research',
    PROJECT: 'Project',
    PUBLICATION: 'Publication',
    ACHIEVEMENT: 'Achievement',
    MILESTONE: 'Milestone',
  },
} as const;
