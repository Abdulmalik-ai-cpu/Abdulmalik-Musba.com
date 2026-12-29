import type { Metadata } from 'next';
import { PageSections } from '@/components/public/page-sections';
import { EmptyState, PageHeader, Prose, Section } from '@/components/public/primitives';
import { ContentUnavailable, NoIdentity, NotConnected } from '@/components/public/states';
import { Timeline } from '@/components/public/timeline';
import { loadIdentity } from '@/lib/identity';
import { publicCopy } from '@/lib/public-copy';
import { isSectionEnabled, loadSectionSwitches, loadTimelineNodes } from '@/lib/public-content';
import { loadPageByKind } from '@/lib/public-page';
import { pageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: '/about',
    title: publicCopy.sections.about,
    description: null,
  });
}

export default async function AboutPage() {
  // A published About page is the owner's own arrangement of their story (§21); the biography
  // records are the fallback while no page exists.
  const configured = await loadPageByKind('ABOUT').catch(() => null);
  if (configured && configured.sections.length > 0) {
    return (
      <>
        <PageHeader title={configured.page.title} intro={configured.page.heroSubheading} />
        <PageSections sections={configured.sections} />
      </>
    );
  }

  const result = await loadIdentity();

  if (result.status === 'not-configured') return <NotConnected />;
  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.identity) return <NoIdentity />;

  const { person, shortBiography, longBiography } = result.identity;
  const biography = longBiography ?? shortBiography;
  const switches = await loadSectionSwitches();
  const showTimeline = isSectionEnabled(switches, 'TIMELINE');
  const timeline = showTimeline ? await loadTimelineNodes() : null;
  const nodes = timeline?.status === 'ready' ? timeline.data : [];

  return (
    <>
      <PageHeader
        title={publicCopy.sections.about}
        intro={person.professionalTitle ?? person.shortIntro}
      />

      {biography ? (
        <Section id="about-biography" title={publicCopy.sections.biography}>
          <Prose markdown={biography} className="prose--lead" />
        </Section>
      ) : (
        <EmptyState
          heading={publicCopy.empty.about.heading}
          body={publicCopy.empty.about.body}
          level={2}
        />
      )}

      {nodes.length > 0 ? (
        <Section id="about-timeline" title={publicCopy.sections.timeline}>
          <Timeline nodes={nodes} />
        </Section>
      ) : null}
    </>
  );
}
