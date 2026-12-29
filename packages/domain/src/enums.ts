/**
 * Value domains shared by the database, the application layer and the UI.
 * Each list mirrors a PostgreSQL enum in database/migrations/0001_enumerations.sql;
 * packages/database/tests/schema.test.ts fails if they drift apart (§103, §104).
 */

export const visibilityValues = ['PUBLIC', 'UNLISTED', 'PRIVATE', 'ADMIN_ONLY'] as const;
export type Visibility = (typeof visibilityValues)[number];

export const documentVisibilityValues = ['PUBLIC', 'PRIVATE', 'ADMIN_ONLY'] as const;
export type DocumentVisibility = (typeof documentVisibilityValues)[number];

export const recordStatusValues = [
  'PLANNED',
  'ONGOING',
  'COMPLETED',
  'PAUSED',
  'WITHDRAWN',
  'ARCHIVED',
] as const;
export type RecordStatus = (typeof recordStatusValues)[number];

/** The publishing lifecycle (§13). One state machine for every content entity. */
export const publishStateValues = [
  'DRAFT',
  'IN_REVIEW',
  'SCHEDULED',
  'PUBLISHED',
  'UNPUBLISHED',
  'ARCHIVED',
] as const;
export type PublishState = (typeof publishStateValues)[number];

/** States a public read accepts; a scheduled record joins them once its moment has passed. */
export const publicPublishStates = ['PUBLISHED'] as const;

export const revisionActionValues = [
  'CREATED',
  'UPDATED',
  'PUBLISHED',
  'UNPUBLISHED',
  'SCHEDULED',
  'ARCHIVED',
  'RESTORED',
  'DUPLICATED',
  'DELETED',
  'AUTO_PUBLISHED',
] as const;
export type RevisionAction = (typeof revisionActionValues)[number];

export const pageKindValues = ['HOME', 'ABOUT', 'CUSTOM'] as const;
export type PageKind = (typeof pageKindValues)[number];

export const pageSectionKindValues = [
  'HERO',
  'INTRODUCTION',
  'BIOGRAPHY',
  'FEATURED_PROJECTS',
  'FEATURED_RESEARCH',
  'SELECTED_PUBLICATIONS',
  'EXPERIENCE',
  'EDUCATION',
  'SKILLS',
  'ACHIEVEMENTS',
  'ARTICLES',
  'TIMELINE',
  'CONTACT_CTA',
  'CUSTOM',
] as const;
export type PageSectionKind = (typeof pageSectionKindValues)[number];

export const navigationMenuValues = [
  'PRIMARY',
  'FOOTER_QUICK',
  'FOOTER_LEGAL',
  'FOOTER_CONTACT',
  'FOOTER_SOCIAL',
] as const;
export type NavigationMenu = (typeof navigationMenuValues)[number];

export const siteSectionValues = [
  'PROJECTS',
  'RESEARCH',
  'PUBLICATIONS',
  'ARTICLES',
  'SKILLS',
  'EDUCATION',
  'EXPERIENCE',
  'ACHIEVEMENTS',
  'TIMELINE',
  'CONTACT',
  'SEARCH',
] as const;
export type SiteSection = (typeof siteSectionValues)[number];

export const robotsPolicyValues = ['INDEX', 'NOINDEX'] as const;
export type RobotsPolicy = (typeof robotsPolicyValues)[number];

/**
 * The reusable vocabulary kinds (§18). Research areas keep their own register (§27); every other
 * shared list lives in `taxonomy_term`, separated by this enum rather than by table.
 */
export const taxonomyKindValues = [
  'CATEGORY',
  'TAG',
  'TOPIC',
  'TECHNOLOGY',
  'INDUSTRY',
  'CONTENT_TYPE',
] as const;
export type TaxonomyKind = (typeof taxonomyKindValues)[number];

/** 301 for a permanent move, 302 for a temporary one (§51). */
export const redirectKindValues = ['PERMANENT', 'TEMPORARY'] as const;
export type RedirectKind = (typeof redirectKindValues)[number];

export const biographyKindValues = ['SHORT', 'LONG'] as const;
export type BiographyKind = (typeof biographyKindValues)[number];

export const languageProficiencyValues = [
  'NATIVE',
  'FLUENT',
  'PROFESSIONAL',
  'INTERMEDIATE',
  'BASIC',
] as const;
export type LanguageProficiency = (typeof languageProficiencyValues)[number];

export const organizationKindValues = [
  'UNIVERSITY',
  'EMPLOYER',
  'COMPANY',
  'RESEARCH_INSTITUTE',
  'NONPROFIT',
  'GOVERNMENT',
  'OTHER',
] as const;
export type OrganizationKind = (typeof organizationKindValues)[number];

export const educationLevelValues = [
  'SECONDARY',
  'UNDERGRADUATE',
  'POSTGRADUATE',
  'DOCTORAL',
  'POSTDOCTORAL',
  'PROFESSIONAL',
  'OTHER',
] as const;
export type EducationLevel = (typeof educationLevelValues)[number];

export const employmentTypeValues = [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'INTERNSHIP',
  'FREELANCE',
  'VOLUNTEER',
  'OTHER',
] as const;
export type EmploymentType = (typeof employmentTypeValues)[number];

export const publicationTypeValues = [
  'JOURNAL_ARTICLE',
  'CONFERENCE_PAPER',
  'BOOK',
  'BOOK_CHAPTER',
  'PREPRINT',
  'TECHNICAL_REPORT',
  'THESIS',
  'POSTER',
  'DATASET',
  'OTHER',
] as const;
export type PublicationType = (typeof publicationTypeValues)[number];

export const skillProficiencyValues = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
export type SkillProficiency = (typeof skillProficiencyValues)[number];

export const achievementKindValues = [
  'AWARD',
  'HONOR',
  'RECOGNITION',
  'MILESTONE',
  'OTHER',
] as const;
export type AchievementKind = (typeof achievementKindValues)[number];

export const externalProfileKindValues = [
  'ORCID',
  'GOOGLE_SCHOLAR',
  'GITHUB',
  'LINKEDIN',
  'WEBSITE',
  'PERSONAL_DOMAIN',
  'REPOSITORY',
  'OTHER',
] as const;
export type ExternalProfileKind = (typeof externalProfileKindValues)[number];

export const externalLinkKindValues = [
  'REPOSITORY',
  'LIVE_SITE',
  'DOI',
  'VIDEO',
  'SLIDES',
  'DATASET',
  'ARTICLE',
  'PROFILE',
  'DOCUMENT',
  'OTHER',
] as const;
export type ExternalLinkKind = (typeof externalLinkKindValues)[number];

export const mediaKindValues = ['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'ARCHIVE', 'OTHER'] as const;
export type MediaKind = (typeof mediaKindValues)[number];

export const mediaRoleValues = ['COVER', 'GALLERY', 'ATTACHMENT', 'ICON'] as const;
export type MediaRole = (typeof mediaRoleValues)[number];

export const documentKindValues = [
  'CV',
  'RESUME',
  'CERTIFICATE',
  'TRANSCRIPT',
  'PUBLICATION',
  'REPORT',
  'PRESENTATION',
  'OTHER',
] as const;
export type DocumentKind = (typeof documentKindValues)[number];

/** Contact inbox lifecycle (§43). */
export const contactStatusValues = [
  'NEW',
  'READ',
  'IN_PROGRESS',
  'RESPONDED',
  'ARCHIVED',
  'SPAM',
] as const;
export type ContactStatus = (typeof contactStatusValues)[number];

export const contactAttemptOutcomeValues = [
  'ACCEPTED',
  'RATE_LIMITED',
  'HONEYPOT',
  'TOO_FAST',
  'TURNSTILE_FAILED',
  'INVALID',
] as const;
export type ContactAttemptOutcome = (typeof contactAttemptOutcomeValues)[number];

/** Notification categories and delivery channels (§44, §56). */
export const notificationKindValues = [
  'CONTACT_SUBMISSION',
  'PUBLISHING_EVENT',
  'SECURITY_ALERT',
  'INTEGRATION_FAILURE',
  'BACKUP_STATUS',
  'SYSTEM_HEALTH',
] as const;
export type NotificationKind = (typeof notificationKindValues)[number];

export const notificationChannelValues = ['IN_APP', 'EMAIL', 'WEBHOOK'] as const;
export type NotificationChannel = (typeof notificationChannelValues)[number];

export const deliveryStatusValues = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type DeliveryStatus = (typeof deliveryStatusValues)[number];

/** Adapters that are actually built; AI, MCP, SDK and CLI remain post-MVP (§96-§101). */
export const integrationKindValues = ['EMAIL', 'ANALYTICS', 'WEBHOOK'] as const;
export type IntegrationKind = (typeof integrationKindValues)[number];

export const integrationStatusValues = [
  'CONNECTED',
  'DISCONNECTED',
  'MISCONFIGURED',
  'ERROR',
] as const;
export type IntegrationStatus = (typeof integrationStatusValues)[number];
