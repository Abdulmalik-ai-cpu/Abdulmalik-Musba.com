import type { Article, Project, Publication, ResearchProject } from '@portfolio/domain';
import { publicMediaUrl } from '@/lib/media';
import { publicCopy } from '@/lib/public-copy';
import {
  toArticleCard,
  toProjectCard,
  toPublicationCard,
  toResearchCard,
} from '@/lib/public-presenters';
import { Card } from './primitives';

/** Project card (§75). The record is mapped once in `public-presenters`, never inline here. */
export function ProjectCard({ project }: { project: Project }) {
  return <Card content={toProjectCard(project)} />;
}

export function ResearchCard({ research }: { research: ResearchProject }) {
  return <Card content={toResearchCard(research)} />;
}

export function ArticleCard({ article }: { article: Article }) {
  return <Card content={toArticleCard(article)} />;
}

/**
 * Publication card (§75). Scholarly output needs more than a title: authors, venue and the DOI
 * link the reader expects. Empty parts are omitted rather than left blank.
 */
export function PublicationCard({ publication }: { publication: Publication }) {
  const card = toPublicationCard(publication);
  const href = card.href;

  return (
    <article className="card">
      <p className="card__eyebrow">{card.eyebrow}</p>
      <h3 className="card__title">
        {href ? (
          <a
            href={href}
            {...(card.external ? { rel: 'noopener noreferrer', target: '_blank' } : {})}
          >
            {publication.title}
          </a>
        ) : (
          publication.title
        )}
      </h3>
      {publication.authors.length > 0 ? (
        <p className="card__meta">
          <span className="visually-hidden">{publicCopy.labels.authors}: </span>
          {publication.authors.join(', ')}
        </p>
      ) : null}
      {publication.venue ? (
        <p className="card__meta">
          <span className="visually-hidden">{publicCopy.labels.venue}: </span>
          {publication.venue}
          {publication.publisher ? ` · ${publication.publisher}` : ''}
        </p>
      ) : null}
      {publication.startDate ? (
        <p className="card__meta">{publication.startDate.slice(0, 4)}</p>
      ) : null}
      {card.summary ? <p className="card__summary">{card.summary}</p> : null}
      {publication.doi ? (
        <p className="card__links">
          <span className="visually-hidden">{publicCopy.labels.doi}: </span>
          <a href={`https://doi.org/${publication.doi}`} rel="noopener noreferrer" target="_blank">
            {publication.doi}
          </a>
        </p>
      ) : null}
      {publication.documentId ? (
        <p className="card__links">
          <a href={publicMediaUrl(publication.documentId)}>{publicCopy.labels.document}</a>
        </p>
      ) : null}
    </article>
  );
}
