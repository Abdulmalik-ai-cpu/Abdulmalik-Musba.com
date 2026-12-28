import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const globalsCss = readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
const publicCss = readFileSync(path.join(root, 'src/app/(public)/public.css'), 'utf8');
const componentDir = path.join(root, 'src/components/public');
const componentFiles = readdirSync(componentDir).filter((file) => file.endsWith('.tsx'));

/** The confirmed palette (§24). These exact values are part of the brand. */
const BRAND_PALETTE: Record<string, string> = {
  '--color-brand-purple': '#780afa',
  '--color-blue': '#067ff2',
  '--color-deep-blue': '#035df7',
  '--color-cyan': '#03c9ca',
  '--color-electric-blue': '#3a31f8',
  '--color-navy': '#102a72',
  '--color-white': '#ffffff',
};

/** The components §75 requires the public design system to offer. */
const REQUIRED_COMPONENTS = [
  'site-header.tsx',
  'site-nav.tsx',
  'site-footer.tsx',
  'hero.tsx',
  'primitives.tsx',
  'record-cards.tsx',
  'records.tsx',
  'timeline.tsx',
  'contact-panel.tsx',
  'page-sections.tsx',
];

const declaredTokens = (css: string) =>
  new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((match) => match[1]));

describe('public design system (§23, §24, §75, §91)', () => {
  it('defines the confirmed brand palette as tokens', () => {
    for (const [token, value] of Object.entries(BRAND_PALETTE)) {
      expect(globalsCss).toMatch(new RegExp(`${token}:\\s*${value};`, 'i'));
    }
  });

  it('keeps a single token layer for colour values', () => {
    const hexInPublicCss = publicCss.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    expect(hexInPublicCss).toEqual([]);

    for (const file of componentFiles) {
      const source = readFileSync(path.join(componentDir, file), 'utf8');
      const hex = source.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
      expect(hex, `${file} must use design tokens, not raw colours`).toEqual([]);
    }
  });

  it('uses only tokens that exist', () => {
    const available = new Set([...declaredTokens(globalsCss), ...declaredTokens(publicCss)]);
    const used = [...publicCss.matchAll(/var\((--[a-z0-9-]+)/gi)].map((match) => match[1]);

    expect(used.length).toBeGreaterThan(10);

    const missing = [...new Set(used)].filter((token) => !available.has(token));
    expect(missing).toEqual([]);
  });

  it('keeps the responsive and accessibility baseline', () => {
    expect(publicCss).toContain('@media (min-width: 48rem)');
    expect(globalsCss).toContain('prefers-reduced-motion: reduce');
    expect(globalsCss).toContain(':focus-visible');
    expect(publicCss).toContain('@media print');
    expect(publicCss).toContain('.visually-hidden');
  });

  it('ships every component the design-system inventory requires', () => {
    for (const file of REQUIRED_COMPONENTS) {
      expect(componentFiles).toContain(file);
    }
  });

  it('keeps components free of data access', () => {
    for (const file of componentFiles) {
      const source = readFileSync(path.join(componentDir, file), 'utf8');
      expect(source, `${file} must not query the database`).not.toContain('@portfolio/database');
      expect(source, `${file} must not call the pool`).not.toContain('getDefaultPool');
    }
  });
});
