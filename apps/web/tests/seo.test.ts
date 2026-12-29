import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  record: null as Record<string, unknown> | null,
  shell: {
    siteName: 'Personal Portfolio',
    tagline: null as string | null,
    description: null as string | null,
    shareMediaId: null as string | null,
    robotsPolicy: 'INDEX' as 'INDEX' | 'NOINDEX',
  },
}));

vi.mock('@portfolio/database', () => ({
  getDefaultPool: () => ({}),
  getSeoRecord: async () => state.record,
}));

vi.mock('@/lib/media', () => ({
  publicMediaUrl: (id: string) => `/media/${id}`,
}));

vi.mock('@/lib/public-site', () => ({
  loadPublicShell: async () => state.shell,
}));

vi.mock('@portfolio/config', () => ({
  getServerEnv: () => ({ NEXT_PUBLIC_SITE_URL: 'https://example.test' }),
}));

const { pageMetadata } = await import('@/lib/seo');

describe('public metadata (§26, §89, §90)', () => {
  it('gives the home page a title, description, canonical URL and Open Graph data', async () => {
    state.record = null;
    state.shell.robotsPolicy = 'INDEX';

    const metadata = await pageMetadata({ path: '/' });

    expect(metadata.title).toEqual({ absolute: 'Personal Portfolio' });
    expect(metadata.description).toBeTruthy();
    expect(metadata.alternates?.canonical).toBe('https://example.test/');
    expect(metadata.openGraph?.title).toBe('Personal Portfolio');
    expect(metadata.openGraph?.description).toBe(metadata.description);
    expect(metadata.openGraph?.url).toBe('https://example.test/');
  });

  it('uses page values when no SEO record exists', async () => {
    state.record = null;
    state.shell.robotsPolicy = 'INDEX';

    const metadata = await pageMetadata({
      path: '/projects/graph',
      title: 'Graph search',
      description: 'A graph retrieval project.',
      type: 'article',
    });

    expect(metadata.title).toBe('Graph search');
    expect(metadata.description).toBe('A graph retrieval project.');
    expect(metadata.alternates?.canonical).toBe('https://example.test/projects/graph');
    expect((metadata.openGraph as { type?: string } | undefined)?.type).toBe('article');
  });

  it('lets a portal record override the page and request NOINDEX', async () => {
    state.shell.robotsPolicy = 'INDEX';
    state.record = {
      path: '/about',
      title: 'About the owner',
      description: 'A recorded description.',
      ogTitle: 'Shared title',
      ogDescription: 'Shared description.',
      ogMediaId: null,
      canonicalOverride: null,
      robotsPolicy: 'NOINDEX',
    };

    const metadata = await pageMetadata({ path: '/about', title: 'About' });

    expect(metadata.title).toBe('About the owner');
    expect(metadata.description).toBe('A recorded description.');
    expect(metadata.openGraph?.title).toBe('Shared title');
    expect(metadata.openGraph?.description).toBe('Shared description.');
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});

describe('metadata fallbacks (§26)', () => {
  it('rejects blank stored values instead of emitting an empty title or description', async () => {
    state.shell.robotsPolicy = 'INDEX';
    state.record = {
      path: '/about',
      title: '   ',
      description: '',
      ogTitle: ' ',
      ogDescription: '',
      ogMediaId: null,
      canonicalOverride: '  ',
      robotsPolicy: null,
    };

    const metadata = await pageMetadata({ path: '/about', title: 'About', description: 'Intro' });

    expect(metadata.title).toBe('About');
    expect(metadata.description).toBe('Intro');
    expect(metadata.alternates?.canonical).toBe('https://example.test/about');
    expect(metadata.openGraph?.title).toBe('About');
    expect(metadata.openGraph?.description).toBe('Intro');
  });

  it('honours the site-wide NOINDEX switch', async () => {
    state.record = null;
    state.shell.robotsPolicy = 'NOINDEX';

    const metadata = await pageMetadata({ path: '/projects' });

    expect(metadata.robots).toEqual({ index: false, follow: false });
    state.shell.robotsPolicy = 'INDEX';
  });
});
