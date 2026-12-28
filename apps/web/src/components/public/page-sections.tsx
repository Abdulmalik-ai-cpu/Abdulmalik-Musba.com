import Link from 'next/link';
import { publicCopy } from '@/lib/public-copy';
import type { CardContent } from '@/lib/public-presenters';
import type { SectionItem, SectionView } from '@/lib/public-page';
import { CardGrid, Prose } from './primitives';

const DEFAULT_HEADINGS: Record<string, string> = {
  FEATURED_PROJECTS: publicCopy.sections.projects,
  FEATURED_RESEARCH: publicCopy.sections.research,
  SELECTED_PUBLICATIONS: publicCopy.sections.publications,
  EXPERIENCE: publicCopy.sections.experience,
  EDUCATION: publicCopy.sections.education,
  SKILLS: publicCopy.sections.skills,
  ACHIEVEMENTS: publicCopy.sections.achievements,
  ARTICLES: publicCopy.sections.writing,
  TIMELINE: publicCopy.sections.timeline,
  CONTACT_CTA: publicCopy.sections.contact,
  INTRODUCTION: publicCopy.sections.about,
  BIOGRAPHY: publicCopy.sections.about,
};

function toCard(item: SectionItem): CardContent {
  return {
    title: item.title,
    href: item.href,
    external: item.external,
    eyebrow: null,
    summary: item.subtitle,
    meta: item.meta,
    tags: [],
  };
}

/**
 * Renders the sections the owner configured on a managed page (§21, §108). Section headings come
 * from the page record; when the owner left one blank the section's own name is used, so no
 * section renders without a heading its readers and screen readers can navigate by.
 */
export function PageSections({ sections }: { sections: readonly SectionView[] }) {
  return (
    <>
      {sections.map((section) => {
        const heading = section.heading ?? DEFAULT_HEADINGS[section.kind] ?? null;
        const headingId = `section-${section.id}`;
        const cards = section.items.map(toCard);
        const isProseOnly = section.body !== null && cards.length === 0;

        if (isProseOnly && !heading) {
          return (
            <div key={section.id} className="section section--prose">
              <Prose markdown={section.body} />
            </div>
          );
        }

        return (
          <section key={section.id} className="section" aria-labelledby={headingId}>
            {heading ? (
              <h2 id={headingId} className="section__title">
                {heading}
              </h2>
            ) : null}
            <Prose markdown={section.body} />

            {cards.length > 0 ? (
              <CardGrid cards={cards} label={heading ?? publicCopy.primaryNavigation} columns={2} />
            ) : null}

            {section.ctaLabel && section.ctaDestination ? (
              <p className="section__cta">
                <Link className="button button--quiet" href={section.ctaDestination}>
                  {section.ctaLabel}
                </Link>
              </p>
            ) : null}
          </section>
        );
      })}
    </>
  );
}
