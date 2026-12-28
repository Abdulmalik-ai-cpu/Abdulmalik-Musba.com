/**
 * A small, dependency-free Markdown renderer for content the owner writes in the CMS (§20, §23).
 *
 * The supported subset is deliberate: paragraphs, headings, lists, block quotes, fenced code,
 * rules, bold/italic/code and links. Everything is HTML-escaped *before* any tag is emitted, so
 * stored text can never inject markup. Anything outside the subset (tables, raw HTML, images in
 * the body) is rendered as plain text rather than silently dropped.
 */

/** Inline code is parked in a slot while the rest of the line is styled, then restored. */
const CODE_SLOT = '\uE000';
const CODE_SLOT_PATTERN = /\uE000(\d+)\uE000/g;

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

/** Only destinations a reader can safely follow: absolute http(s), mail, site paths, anchors. */
function isSafeHref(href: string): boolean {
  if (/^https?:\/\//i.test(href)) return true;
  if (/^mailto:/i.test(href)) return true;
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  return href.startsWith('#');
}

function renderInline(source: string): string {
  const codeSpans: string[] = [];

  let text = escapeHtml(source).replace(/`([^`]+)`/g, (_match, code: string) => {
    const index = codeSpans.push(`<code>${code}</code>`) - 1;
    return `${CODE_SLOT}${index}${CODE_SLOT}`;
  });

  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, href: string) =>
    isSafeHref(href) ? `<a href="${href}">${label}</a>` : match,
  );
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  text = text.replace(/(^|[\s(])_([^_\s][^_]*)_/g, '$1<em>$2</em>');

  return text.replace(CODE_SLOT_PATTERN, (_match, index: string) => codeSpans[Number(index)] ?? '');
}

export interface MarkdownOptions {
  /**
   * Heading levels are shifted so the page keeps one h1 (§25, §92). Body content starts at h2 by
   * default because the page already renders its title as h1.
   */
  headingOffset?: number;
}

interface ListItem {
  text: string;
  depth: number;
}

function renderList(items: ListItem[]): string {
  const markerOf = (text: string) => (/^\d+\./.test(text) ? 'ol' : 'ul');
  const baseDepth = Math.min(...items.map((item) => item.depth));
  const parts: string[] = [];

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item || item.depth > baseDepth) continue;

    const children: ListItem[] = [];
    let cursor = index + 1;
    while (cursor < items.length && (items[cursor]?.depth ?? 0) > baseDepth) {
      const child = items[cursor];
      if (child) children.push(child);
      cursor += 1;
    }

    const body = renderInline(item.text.replace(/^(\d+\.|[-*])\s+/, ''));
    const nested = children.length > 0 ? renderList(children) : '';

    parts.push(`<li>${body}${nested}</li>`);
    index = cursor - 1;
  }

  // The list type follows the first item's marker: `1.` makes an ordered list, `-` an unordered one.
  const tag = markerOf(items[0]?.text ?? '');
  return `<${tag}>${parts.join('')}</${tag}>`;
}

export function renderMarkdown(source: string, options: MarkdownOptions = {}): string {
  const headingOffset = Math.min(Math.max(options.headingOffset ?? 1, 0), 5);
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: string[] = [];

  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';

    if (line.trim() === '') {
      index += 1;
      continue;
    }

    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const language = fence[1] ?? '';
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index] ?? '')) {
        body.push(lines[index] ?? '');
        index += 1;
      }
      index += 1;
      const className = language ? ` class="language-${escapeHtml(language)}"` : '';
      blocks.push(`<pre><code${className}>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = Math.min((heading[1] ?? '').length + headingOffset, 6);
      blocks.push(`<h${level}>${renderInline(heading[2] ?? '')}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^(---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push('<hr />');
      index += 1;
      continue;
    }

    const listStart = /^(\s*)([-*]|\d+\.)\s+/.exec(line);
    if (listStart) {
      const items: ListItem[] = [];
      while (index < lines.length) {
        const current = lines[index] ?? '';
        const match = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(current);
        if (!match) break;
        items.push({
          text: `${match[2]} ${match[3]}`,
          depth: Math.min((match[1] ?? '').length, 3) > 0 ? 1 : 0,
        });
        index += 1;
      }
      blocks.push(renderList(items));
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoted: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index] ?? '')) {
        quoted.push((lines[index] ?? '').replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push(`<blockquote><p>${renderInline(quoted.join(' '))}</p></blockquote>`);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? '';
      if (
        current.trim() === '' ||
        /^```/.test(current) ||
        /^(#{1,6})\s+/.test(current) ||
        /^(\s*)([-*]|\d+\.)\s+/.test(current) ||
        /^>\s?/.test(current) ||
        /^(---|\*\*\*|___)\s*$/.test(current)
      ) {
        break;
      }
      paragraph.push(current.trim());
      index += 1;
    }
    blocks.push(`<p>${renderInline(paragraph.join(' '))}</p>`);
  }

  return blocks.join('\n');
}
