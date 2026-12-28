import Link from 'next/link';
import type { ReactNode } from 'react';
import { renderMarkdown } from '@/lib/markdown';
import type { CardContent } from '@/lib/public-presenters';

/**
 * The design-system primitives (§23, §75). They are synchronous and take plain props, so they
 * render identically on the server and in tests, and they carry no data-fetching logic.
 */

export function PageHeader({
  title,
  intro,
  id = 'page-title',
}: {
  title: string;
  intro?: string | null;
  id?: string;
}) {
  return (
    <header className="page-header">
      <h1 id={id}>{title}</h1>
      {intro ? <p className="page-header__intro">{intro}</p> : null}
    </header>
  );
}

export function Section({
  id,
  title,
  description,
  action,
  children,
}: {
  id: string;
  title: string;
  description?: string | null;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section" aria-labelledby={id}>
      <div className="section__head">
        <h2 id={id} className="section__title">
          {title}
        </h2>
        {action ? <div className="section__action">{action}</div> : null}
      </div>
      {description ? <p className="section__description">{description}</p> : null}
      {children}
    </section>
  );
}

export function EmptyState({
  heading,
  body,
  level = 1,
}: {
  heading: string;
  body: string;
  level?: 1 | 2;
}) {
  const id = `empty-${heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const Heading = level === 1 ? 'h1' : 'h2';

  return (
    <div className="empty-state" role="status">
      <Heading id={id}>{heading}</Heading>
      <p className="muted">{body}</p>
    </div>
  );
}

export function TagList({ tags, label }: { tags: readonly string[]; label: string }) {
  if (tags.length === 0) return null;

  return (
    <ul className="tag-list" aria-label={label}>
      {tags.map((tag) => (
        <li key={tag} className="tag">
          {tag}
        </li>
      ))}
    </ul>
  );
}

export function MetaList({
  items,
  label,
}: {
  items: Array<{ term: string; value: ReactNode }>;
  label?: string;
}) {
  const present = items.filter((item) => item.value !== null && item.value !== undefined);

  if (present.length === 0) return null;

  return (
    <dl className="meta-list" aria-label={label}>
      {present.map((item) => (
        <div key={item.term} className="meta-list__row">
          <dt>{item.term}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Renders stored Markdown. The renderer escapes HTML before it emits any tag, so the markup
 * below cannot contain owner-supplied script (§36).
 */
export function Prose({ markdown, className }: { markdown: string | null; className?: string }) {
  if (!markdown || markdown.trim() === '') return null;

  return (
    <div
      className={className ? `prose ${className}` : 'prose'}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(markdown) }}
    />
  );
}

export function Card({ content }: { content: CardContent }) {
  const title = content.href ? (
    content.external ? (
      <a href={content.href} rel="noopener noreferrer" target="_blank">
        {content.title}
      </a>
    ) : (
      <Link href={content.href}>{content.title}</Link>
    )
  ) : (
    content.title
  );

  return (
    <article className="card">
      {content.eyebrow ? <p className="card__eyebrow">{content.eyebrow}</p> : null}
      <h3 className="card__title">{title}</h3>
      {content.meta ? <p className="card__meta">{content.meta}</p> : null}
      {content.summary ? <p className="card__summary">{content.summary}</p> : null}
      <TagList tags={content.tags} label={content.title} />
    </article>
  );
}

export function CardGrid({
  cards,
  label,
  columns = 2,
}: {
  cards: CardContent[];
  label: string;
  columns?: 1 | 2 | 3;
}) {
  if (cards.length === 0) return null;

  return (
    <ul className={`card-grid card-grid--${columns}`} aria-label={label}>
      {cards.map((card) => (
        <li key={card.href ?? card.title}>
          <Card content={card} />
        </li>
      ))}
    </ul>
  );
}
