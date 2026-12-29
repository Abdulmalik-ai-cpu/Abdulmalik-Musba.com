import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ContactPanel } from '@/components/public/contact-panel';
import { Hero } from '@/components/public/hero';
import { PageSections } from '@/components/public/page-sections';
import {
  Card,
  CardGrid,
  EmptyState,
  MetaList,
  Prose,
  Section,
  TagList,
} from '@/components/public/primitives';
import { PublicationCard } from '@/components/public/record-cards';
import { SearchForm } from '@/components/public/search-form';
import { StructuredData } from '@/components/public/structured-data';
import { TermChips } from '@/components/public/term-chips';
import { SiteFooter } from '@/components/public/site-footer';
import { SiteHeader } from '@/components/public/site-header';
import { SiteNav } from '@/components/public/site-nav';
import { Timeline } from '@/components/public/timeline';
import { buildTimeline } from '@/lib/timeline';
import type { Publication } from '@portfolio/domain';

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

const navigation = [
  {
    id: 'nav-1',
    label: 'Projects',
    destination: '/projects',
    isExternal: false,
    opensInNewTab: false,
  },
  {
    id: 'nav-2',
    label: 'GitHub',
    destination: 'https://github.com/example',
    isExternal: true,
    opensInNewTab: true,
  },
];

describe('public components (§75)', () => {
  it('marks the current page in the primary navigation (§25)', () => {
    const markup = html(<SiteNav items={navigation} ariaCurrent="/projects" />);

    expect(markup).toContain('aria-label="Primary"');
    expect(markup).toContain('<span aria-current="page">Projects</span>');
    expect(markup).toContain('href="https://github.com/example"');
  });

  it('marks a menu item current for its detail pages too', () => {
    const markup = html(<SiteNav items={navigation} ariaCurrent="/projects/ephemeral-rag" />);

    expect(markup).toContain('<span aria-current="page">Projects</span>');
  });

  it('opens external menu items safely in a new tab', () => {
    const markup = html(<SiteNav items={navigation} />);

    expect(markup).toContain('href="/projects"');
    expect(markup).toContain('href="https://github.com/example"');
    expect(markup).toContain('rel="noopener noreferrer"');
    expect(markup).toContain('target="_blank"');
  });

  it('renders the header brand, tagline and menu', () => {
    const markup = html(
      <SiteHeader
        siteName="Abdulmalik Musba"
        tagline="Systems and retrieval"
        logoUrl={null}
        navigation={navigation}
        currentPath={null}
      />,
    );

    expect(markup).toContain('Abdulmalik Musba');
    expect(markup).toContain('Systems and retrieval');
    expect(markup).toContain('<nav');
  });

  it('renders only the footer groups that have links (§110)', () => {
    const markup = html(
      <SiteFooter
        groups={{
          quick: navigation,
          legal: [],
          contact: [],
          social: [],
        }}
        copyrightText="© 2026 Abdulmalik Musba"
        note={null}
      />,
    );

    expect(markup).toContain('Quick links');
    expect(markup).not.toContain('Legal');
    expect(markup).toContain('© 2026 Abdulmalik Musba');
  });

  it('renders the hero with a portrait that has real alt text (§46)', () => {
    const markup = html(
      <Hero
        heading="Abdulmalik Musba"
        eyebrow="Engineer"
        intro="Builds retrieval systems"
        portrait={{
          id: 'media-1',
          altText: 'Portrait of Abdulmalik',
          width: 640,
          height: 800,
        }}
        actions={[{ label: 'Contact', href: '/contact' }]}
      />,
    );

    expect(markup).toContain('<h1>Abdulmalik Musba</h1>');
    expect(markup).toContain('alt="Portrait of Abdulmalik"');
    expect(markup).toContain('src="/api/v1/media/media-1"');
    expect(markup).toContain('width="640"');
    expect(markup).toContain('href="/contact"');
  });

  it('falls back to the heading when a portrait has no alt text', () => {
    const markup = html(
      <Hero
        heading="Abdulmalik Musba"
        portrait={{ id: 'media-2', altText: null, width: null, height: null }}
      />,
    );

    expect(markup).toContain('alt="Abdulmalik Musba"');
  });

  it('renders a section with a labelled heading (§92)', () => {
    const markup = html(
      <Section id="projects" title="Projects">
        <p>Body</p>
      </Section>,
    );

    expect(markup).toContain('aria-labelledby="projects"');
    expect(markup).toContain('<h2 id="projects"');
  });

  it('announces empty states instead of showing an empty list (§79)', () => {
    const markup = html(<EmptyState heading="No projects yet" body="Nothing published." />);

    expect(markup).toContain('role="status"');
    expect(markup).toContain('No projects yet');
  });

  it('renders a card link internally and an external card link safely', () => {
    const internal = html(
      <Card
        content={{
          title: 'Project',
          href: '/projects/one',
          external: false,
          eyebrow: null,
          summary: null,
          meta: null,
          tags: [],
        }}
      />,
    );
    const external = html(
      <Card
        content={{
          title: 'Paper',
          href: 'https://doi.org/10.1000/xyz',
          external: true,
          eyebrow: null,
          summary: null,
          meta: null,
          tags: [],
        }}
      />,
    );

    expect(internal).toContain('href="/projects/one"');
    expect(external).toContain('rel="noopener noreferrer"');
  });

  it('renders tags and description lists with accessible labels', () => {
    const markup = html(
      <>
        <TagList tags={['TypeScript', 'PostgreSQL']} label="Technologies" />
        <MetaList
          items={[
            { term: 'Role', value: 'Engineer' },
            { term: 'Empty', value: null },
          ]}
        />
      </>,
    );

    expect(markup).toContain('aria-label="Technologies"');
    expect(markup).toContain('<dt>Role</dt>');
    expect(markup).not.toContain('Empty');
  });

  it('renders prose from stored Markdown without allowing raw HTML', () => {
    const markup = html(<Prose markdown={'## Heading\n\n**Bold** <img src=x onerror=alert(1)>'} />);

    expect(markup).toContain('<h3>Heading</h3>');
    expect(markup).toContain('<strong>Bold</strong>');
    expect(markup).not.toContain('<img');
  });

  it('renders nothing for empty prose', () => {
    expect(html(<Prose markdown={null} />)).toBe('');
    expect(html(<Prose markdown="   " />)).toBe('');
  });

  it('renders a publication with authors, venue and DOI (§9)', () => {
    const publication = {
      id: 'pub-1',
      title: 'Retrieval at the edge',
      slug: 'retrieval-at-the-edge',
      publicationType: 'CONFERENCE_PAPER',
      venue: 'NeurIPS',
      publisher: 'Curran',
      doi: '10.1000/xyz',
      abstract: 'Abstract',
      keywords: ['retrieval'],
      authors: ['A. Musba', 'B. Coauthor'],
      citationText: null,
      externalUrl: null,
      documentId: null,
      startDate: '2023-05-01',
      endDate: null,
      isCurrent: false,
      displayOrder: 0,
      visibility: 'PUBLIC',
      isFeatured: false,
      evidenceUrl: null,
      createdAt: '2023-05-01T00:00:00.000Z',
      updatedAt: '2023-05-01T00:00:00.000Z',
    } as unknown as Publication;

    const markup = html(<PublicationCard publication={publication} />);

    expect(markup).toContain('A. Musba, B. Coauthor');
    expect(markup).toContain('NeurIPS · Curran');
    expect(markup).toContain('href="https://doi.org/10.1000/xyz"');
    expect(markup).toContain('Conference paper');
  });

  it('groups the timeline by year with links (§10)', () => {
    const nodes = buildTimeline([
      {
        id: 'a',
        kind: 'PROJECT',
        title: 'Portfolio',
        startDate: '2024-01-01',
        href: '/projects/portfolio',
      },
      { id: 'b', kind: 'EDUCATION', title: 'BSc', startDate: '2019-09-01' },
    ]);

    const markup = html(<Timeline nodes={nodes} />);

    expect(markup).toContain('2024');
    expect(markup).toContain('href="/projects/portfolio"');
    expect(markup).toContain('<h3 id="timeline-2019"');
  });

  it('renders the contact panel only with published channels (§9)', () => {
    const markup = html(<ContactPanel email="hello@example.com" profiles={[]} />);
    expect(markup).toContain('href="mailto:hello@example.com"');

    const empty = html(<ContactPanel email={null} profiles={[]} />);
    expect(empty).toContain('No contact details published');
  });

  it('lists configured contact links beside the mail address (§9)', () => {
    const markup = html(
      <ContactPanel
        email="hello@example.com"
        profiles={[]}
        links={[
          {
            id: 'l1',
            label: 'Book a call',
            destination: 'https://cal.example.com/me',
            isExternal: true,
            opensInNewTab: true,
          },
        ]}
      />,
    );

    expect(markup).toContain('href="https://cal.example.com/me"');
    expect(markup).toContain('Book a call');
    expect(markup).toContain('rel="noopener noreferrer"');
  });

  it('keeps the contact panel when only links are configured (§9)', () => {
    const markup = html(
      <ContactPanel
        email={null}
        profiles={[]}
        links={[
          {
            id: 'l1',
            label: 'Contact form',
            destination: '/contact',
            isExternal: false,
            opensInNewTab: false,
          },
        ]}
      />,
    );

    expect(markup).toContain('Contact form');
    expect(markup).not.toContain('No contact details published');
  });

  it('renders managed page sections with headings and cards (§21)', () => {
    const markup = html(
      <PageSections
        sections={[
          {
            id: 's1',
            kind: 'INTRODUCTION',
            heading: null,
            body: 'Hello there',
            ctaLabel: null,
            ctaDestination: null,
            items: [],
          },
          {
            id: 's2',
            kind: 'FEATURED_PROJECTS',
            heading: null,
            body: null,
            ctaLabel: 'All projects',
            ctaDestination: '/projects',
            items: [
              {
                id: 'i1',
                title: 'Portfolio',
                subtitle: 'A site',
                meta: '2024',
                href: '/projects/portfolio',
                external: false,
              },
            ],
          },
        ]}
      />,
    );

    expect(markup).toContain('Hello there');
    expect(markup).toContain('<h2 id="section-s2"');
    expect(markup).toContain('href="/projects/portfolio"');
    expect(markup).toContain('href="/projects"');
  });

  it('renders a card grid list with an accessible label', () => {
    const markup = html(
      <CardGrid
        cards={[
          {
            title: 'One',
            href: '/projects/one',
            external: false,
            eyebrow: null,
            summary: null,
            meta: null,
            tags: [],
          },
        ]}
        label="Projects"
      />,
    );

    expect(markup).toContain('aria-label="Projects"');
    expect(markup).toContain('<li>');
  });
});

describe('search and discovery components (§17, §18, §26)', () => {
  it('submits search as a plain GET request with the query in the URL', () => {
    const markup = html(<SearchForm query="retrieval" term={null} />);

    expect(markup).toContain('action="/search"');
    expect(markup).toContain('method="get"');
    expect(markup).toContain('name="q"');
    expect(markup).toContain('value="retrieval"');
    expect(markup).not.toContain('name="term"');
  });

  it('keeps an active term filter on the next search', () => {
    const markup = html(<SearchForm query="" term="knowledge-graph" />);

    expect(markup).toContain('<input type="hidden" name="term" value="knowledge-graph"/>');
  });

  it('links every term chip into the search page', () => {
    const term = (id: string, name: string, slug: string) => ({
      id,
      kind: 'TAG' as const,
      name,
      slug,
      description: null,
      parentId: null,
      displayOrder: 0,
      isFeatured: false,
      createdAt: new Date('2024-01-01T00:00:00Z'),
      updatedAt: new Date('2024-01-01T00:00:00Z'),
    });

    const markup = html(
      <TermChips terms={[term('1', 'Knowledge graph', 'knowledge-graph')]} label="Tags" />,
    );

    expect(markup).toContain('href="/search?term=knowledge-graph"');
    expect(markup).toContain('Knowledge graph');
    expect(markup).toContain('rel="tag"');
  });

  it('renders JSON-LD and cannot be closed by a stored title', () => {
    const markup = html(
      <StructuredData
        data={{ '@type': 'Thing', name: 'Safe </script><script>alert(1)</script>' }}
      />,
    );

    expect(markup).toContain('type="application/ld+json"');
    expect(markup).not.toContain('</script><script>alert(1)');
    expect(markup).toContain('\\u003c/script');
  });
});
