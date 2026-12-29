import type { Metadata } from 'next';
import { Hero } from '@/components/public/hero';
import { PageSections } from '@/components/public/page-sections';
import { CardGrid, Prose, Section } from '@/components/public/primitives';
import { ContentUnavailable, NoIdentity, NotConnected } from '@/components/public/states';
import { StructuredData } from '@/components/public/structured-data';
import { loadIdentity } from '@/lib/identity';
import { mediaSize, mediaUrl } from '@/lib/media';
import { publicCopy } from '@/lib/public-copy';
import {
  isSectionEnabled,
  loadArticles,
  loadProjects,
  loadSectionSwitches,
} from '@/lib/public-content';
import { loadPageByKind } from '@/lib/public-page';
import { toArticleCard, toProjectCard } from '@/lib/public-presenters';
import { absoluteUrl, pageMetadata } from '@/lib/seo';
import { personSchema } from '@/lib/structured-data';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({ path: '/' });
}

const HIGHLIGHT_LIMIT = 3;

export default async function HomePage() {
  // A configured, published homepage takes precedence (§21, §108); the identity hero is the
  // fallback while the owner has not built one.
  const configured = await loadPageByKind('HOME').catch(() => null);
  if (configured && configured.sections.length > 0) {
    const { page, sections } = configured;

    return (
      <>
        <Hero
          heading={page.heroHeading ?? page.title}
          eyebrow={null}
          intro={page.heroSubheading}
          actions={
            page.heroCtaLabel && page.heroCtaDestination
              ? [{ label: page.heroCtaLabel, href: page.heroCtaDestination }]
              : []
          }
        />
        <PageSections sections={sections} />
      </>
    );
  }

  return <IdentityHome />;
}

/**
 * The home page while no managed page exists: the published identity, then the two most useful
 * record lists. Every block is gated on its section switch and hides when empty (§79, §107).
 */
async function IdentityHome() {
  const result = await loadIdentity();

  if (result.status === 'not-configured') return <NotConnected />;
  if (result.status === 'unavailable') return <ContentUnavailable />;

  const { identity } = result;
  if (!identity) return <NoIdentity />;

  const { person, shortBiography, externalProfiles, languages } = identity;
  const displayName = person.displayName ?? person.fullName;
  const portrait = person.profileMedia;
  const size = portrait ? mediaSize(portrait) : null;

  const switches = await loadSectionSwitches();
  const projectsEnabled = isSectionEnabled(switches, 'PROJECTS');
  const articlesEnabled = isSectionEnabled(switches, 'ARTICLES');

  const [projects, articles] = await Promise.all([
    projectsEnabled ? loadProjects() : Promise.resolve(null),
    articlesEnabled ? loadArticles() : Promise.resolve(null),
  ]);

  const projectCards =
    projects?.status === 'ready' ? projects.data.slice(0, HIGHLIGHT_LIMIT).map(toProjectCard) : [];
  const articleCards =
    articles?.status === 'ready' ? articles.data.slice(0, HIGHLIGHT_LIMIT).map(toArticleCard) : [];

  const portraitUrl = mediaUrl(portrait);

  return (
    <>
      <StructuredData
        data={personSchema({
          name: displayName,
          url: absoluteUrl('/'),
          description: person.shortIntro ?? (shortBiography ? undefined : null),
          imageUrl: portraitUrl,
          jobTitle: person.professionalTitle,
          sameAs: externalProfiles
            .map((profile) => profile.url)
            .filter((url): url is string => Boolean(url)),
        })}
      />

      <Hero
        heading={displayName}
        eyebrow={person.professionalTitle}
        intro={person.shortIntro}
        body={shortBiography ? <Prose markdown={shortBiography} /> : null}
        portrait={portrait && size ? { ...portrait, width: size.width, height: size.height } : null}
        actions={[
          ...(person.contactEmail
            ? [{ label: publicCopy.labels.contact, href: `mailto:${person.contactEmail}` }]
            : []),
          ...(projectsEnabled ? [{ label: publicCopy.sections.projects, href: '/projects' }] : []),
        ]}
        facts={
          <dl className="hero__fact-list">
            {person.locationText ? (
              <div>
                <dt>{publicCopy.labels.basedIn}</dt>
                <dd>{person.locationText}</dd>
              </div>
            ) : null}
            {person.nationalityText ? (
              <div>
                <dt>{publicCopy.labels.nationality}</dt>
                <dd>{person.nationalityText}</dd>
              </div>
            ) : null}
            {languages.length > 0 ? (
              <div>
                <dt>{publicCopy.labels.languages}</dt>
                <dd>
                  {languages.map((language) => language.label ?? language.languageCode).join(', ')}
                </dd>
              </div>
            ) : null}
          </dl>
        }
      />

      {projectCards.length > 0 ? (
        <Section id="home-projects" title={publicCopy.sections.projects}>
          <CardGrid cards={projectCards} label={publicCopy.sections.projects} columns={3} />
        </Section>
      ) : null}

      {articleCards.length > 0 ? (
        <Section id="home-writing" title={publicCopy.sections.writing}>
          <CardGrid cards={articleCards} label={publicCopy.sections.writing} columns={3} />
        </Section>
      ) : null}

      {externalProfiles.length > 0 ? (
        <Section id="home-profiles" title={publicCopy.labels.elsewhere}>
          <ul className="link-list">
            {externalProfiles.map((profile) => (
              <li key={profile.id}>
                <a href={profile.url} rel="me noopener noreferrer" target="_blank">
                  {profile.label ?? profile.handle ?? publicCopy.labels.elsewhere}
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
