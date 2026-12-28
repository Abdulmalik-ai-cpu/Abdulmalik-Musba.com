import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '@/lib/markdown';

describe('public Markdown renderer (§20, §23)', () => {
  it('escapes HTML before it emits any markup (§36)', () => {
    const html = renderMarkdown('<script>alert("x")</script>');

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('escapes attribute-breaking quotes inside code fences', () => {
    const html = renderMarkdown('```ts\nconst x = "</code><img onerror=alert(1)>";\n```');

    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;/code&gt;');
    expect(html).toContain('<pre><code class="language-ts">');
  });

  it('keeps links that a reader can follow and refuses the rest', () => {
    const safe = renderMarkdown('[Projects](https://example.com/projects)');
    expect(safe).toContain('<a href="https://example.com/projects">Projects</a>');

    const relative = renderMarkdown('[About](/about)');
    expect(relative).toContain('<a href="/about">About</a>');

    const unsafe = renderMarkdown('[Click](javascript:alert(1))');
    expect(unsafe).not.toContain('href=');
    expect(unsafe).toContain('javascript:alert(1)');

    const protocolRelative = renderMarkdown('[Off-site](//evil.example)');
    expect(protocolRelative).not.toContain('href=');
  });

  it('renders headings, emphasis, inline code, lists and quotes', () => {
    const html = renderMarkdown(
      [
        '# Title',
        '',
        'Some **bold** and *italic* and `code`.',
        '',
        '- one',
        '- two',
        '',
        '> quote',
      ].join('\n'),
    );

    expect(html).toContain('<h2>Title</h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(html).toContain('<blockquote><p>quote</p></blockquote>');
  });

  it('protects inline code from emphasis rules', () => {
    const html = renderMarkdown('Use `a * b * c` literally');

    expect(html).toContain('<code>a * b * c</code>');
    expect(html).not.toContain('<em>');
  });

  it('keeps heading levels below the page title (§25, §92)', () => {
    expect(renderMarkdown('## Section')).toContain('<h3>Section</h3>');
    expect(renderMarkdown('# Title', { headingOffset: 0 })).toContain('<h1>Title</h1>');
  });

  it('renders ordered lists, nested items and rules', () => {
    const html = renderMarkdown(['1. first', '2. second', '   - nested', '', '---'].join('\n'));

    expect(html).toContain('<ol><li>first</li><li>second<ul><li>nested</li></ul></li></ol>');
    expect(html).toContain('<hr />');
  });

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('   \n\n ')).toBe('');
  });
});
