import { describe, expect, it } from 'vitest';
import {
  articleSchema,
  breadcrumbSchema,
  creativeWorkSchema,
  personSchema,
  scholarlyArticleSchema,
  webSiteSchema,
} from '@/lib/structured-data';

describe('structured data (§26, §90)', () => {
  it('describes the site with a working search action', () => {
    const schema = webSiteSchema({
      name: 'Abdulmalik Musba',
      url: 'https://example.test/',
      description: 'Portfolio',
      searchPath: '/search',
    });

    expect(schema).toMatchObject({
      '@type': 'WebSite',
      name: 'Abdulmalik Musba',
      url: 'https://example.test/',
    });
    expect(schema.potentialAction).toEqual({
      '@type': 'SearchAction',
      target: 'https://example.test/search?q={search_term_string}',
      'query-input': 'required name=search_term_string',
    });
  });

  it('omits the search action when there is no search route', () => {
    const schema = webSiteSchema({ name: 'Site', url: 'https://example.test' });
    expect(schema.potentialAction).toBeUndefined();
  });

  it('describes a person without inventing values', () => {
    const schema = personSchema({ name: 'A Person', url: 'https://example.test' });

    expect(schema).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: 'A Person',
      url: 'https://example.test',
    });
  });

  it('carries profiles, title and image only when they exist', () => {
    const schema = personSchema({
      name: 'A Person',
      url: 'https://example.test',
      jobTitle: 'Engineer',
      imageUrl: 'https://example.test/portrait.jpg',
      sameAs: ['https://github.com/example'],
    });

    expect(schema.jobTitle).toBe('Engineer');
    expect(schema.image).toBe('https://example.test/portrait.jpg');
    expect(schema.sameAs).toEqual(['https://github.com/example']);
  });

  it('describes an article with its dates and cover', () => {
    const schema = articleSchema({
      title: 'On search',
      url: 'https://example.test/writing/on-search',
      description: 'Notes',
      datePublished: '2024-05-01T00:00:00.000Z',
      dateModified: '2024-06-01T00:00:00.000Z',
      imageUrl: 'https://example.test/cover.jpg',
      authorName: 'A Person',
    });

    expect(schema).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'On search',
      datePublished: '2024-05-01T00:00:00.000Z',
      author: { '@type': 'Person', name: 'A Person' },
    });
  });

  it('gives a publication a DOI identifier and a periodical container', () => {
    const schema = scholarlyArticleSchema({
      title: 'A paper',
      url: 'https://example.test/publications',
      doi: '10.1000/xyz',
      venue: 'Journal of Tests',
      publisher: 'Test Press',
      authors: ['A Person', 'B Person'],
    });

    expect(schema.identifier).toEqual({
      '@type': 'PropertyValue',
      propertyID: 'DOI',
      value: '10.1000/xyz',
    });
    expect(schema.isPartOf).toEqual({ '@type': 'Periodical', name: 'Journal of Tests' });
    expect(schema.author).toHaveLength(2);
  });

  it('keeps project keywords as one comma-separated string', () => {
    const schema = creativeWorkSchema({
      name: 'Graph search',
      url: 'https://example.test/projects/graph-search',
      keywords: ['search', 'graph'],
      codeRepository: 'https://github.com/example/graph',
    });

    expect(schema.keywords).toBe('search, graph');
    expect(schema.codeRepository).toBe('https://github.com/example/graph');
  });

  it('numbers breadcrumb items from one', () => {
    const schema = breadcrumbSchema([
      { name: 'Home', url: 'https://example.test/' },
      { name: 'Writing', url: 'https://example.test/writing' },
    ]);

    expect(schema.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.test/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Writing',
        item: 'https://example.test/writing',
      },
    ]);
  });
});
