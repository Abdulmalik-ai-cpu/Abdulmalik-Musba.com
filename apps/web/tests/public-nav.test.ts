import { describe, expect, it } from 'vitest';
import { filterEnabledNavigation, sectionForPath, SECTION_ROUTES } from '@/lib/public-nav';

describe('public navigation (§9, §107)', () => {
  it('maps section routes and their detail pages to the owning section', () => {
    expect(sectionForPath('/projects')).toBe('PROJECTS');
    expect(sectionForPath('/projects/ephemeral-rag')).toBe('PROJECTS');
    expect(sectionForPath('/writing/why-types?ref=home')).toBe('ARTICLES');
    expect(sectionForPath('/research/')).toBe('RESEARCH');
    expect(sectionForPath('/')).toBeNull();
  });

  it('does not confuse a custom page with a section route', () => {
    expect(sectionForPath('/pages/projects')).toBeNull();
    expect(sectionForPath('/publications-archive')).toBeNull();
  });

  it('keeps every public section reachable through one route', () => {
    expect(new Set(Object.values(SECTION_ROUTES)).size).toBe(Object.keys(SECTION_ROUTES).length);
  });

  it('removes menu items for switched-off sections only', () => {
    const items = [
      { id: '1', destination: '/projects' },
      { id: '2', destination: '/research/ongoing' },
      { id: '3', destination: '/pages/cv' },
      { id: '4', destination: 'https://example.com' },
    ];

    const kept = filterEnabledNavigation(items, (section) => section !== 'RESEARCH');

    expect(kept.map((item) => item.id)).toEqual(['1', '3', '4']);
  });

  it('keeps everything when every section is enabled', () => {
    const items = [{ id: '1', destination: '/skills' }];

    expect(filterEnabledNavigation(items, () => true)).toHaveLength(1);
  });
});
