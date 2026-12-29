import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const appDir = path.resolve(import.meta.dirname, '../src/app/(public)');

/** The public pages §9 requires. Each one must exist as a real route, not a placeholder. */
const ROUTES: Array<{ file: string; section?: string }> = [
  { file: 'page.tsx' },
  { file: 'about/page.tsx' },
  { file: 'education/page.tsx', section: 'EDUCATION' },
  { file: 'experience/page.tsx', section: 'EXPERIENCE' },
  { file: 'research/page.tsx', section: 'RESEARCH' },
  { file: 'research/[slug]/page.tsx', section: 'RESEARCH' },
  { file: 'projects/page.tsx', section: 'PROJECTS' },
  { file: 'projects/[slug]/page.tsx', section: 'PROJECTS' },
  { file: 'publications/page.tsx', section: 'PUBLICATIONS' },
  { file: 'publications/[slug]/page.tsx', section: 'PUBLICATIONS' },
  { file: 'skills/page.tsx', section: 'SKILLS' },
  { file: 'achievements/page.tsx', section: 'ACHIEVEMENTS' },
  { file: 'writing/page.tsx', section: 'ARTICLES' },
  { file: 'writing/[slug]/page.tsx', section: 'ARTICLES' },
  { file: 'timeline/page.tsx', section: 'TIMELINE' },
  { file: 'contact/page.tsx', section: 'CONTACT' },
  { file: 'pages/[slug]/page.tsx' },
  { file: 'search/page.tsx', section: 'SEARCH' },
  { file: '[...path]/route.ts' },
  { file: 'not-found.tsx' },
];

describe('public page inventory (§9, §107)', () => {
  it.each(ROUTES)('ships $file', ({ file }) => {
    expect(existsSync(path.join(appDir, file))).toBe(true);
  });

  it.each(ROUTES.filter((route) => route.section))(
    'gates $file on its section switch',
    ({ file, section }) => {
      const source = readFileSync(path.join(appDir, file), 'utf8');

      expect(source).toContain('requireSection');
      expect(source).toContain(`'${section}'`);
    },
  );

  it('builds title, description, canonical and Open Graph data for every public page', () => {
    for (const { file } of ROUTES.filter((route) => route.file.endsWith('page.tsx'))) {
      const source = readFileSync(path.join(appDir, file), 'utf8');
      expect(source, `${file} must use pageMetadata`).toContain('pageMetadata');
    }
  });

  it('renders every record page through the shared public loader, not the database', () => {
    for (const { file } of ROUTES) {
      const source = readFileSync(path.join(appDir, file), 'utf8');
      expect(source, `${file} must not query the database directly`).not.toContain(
        '@portfolio/database',
      );
    }
  });
});
