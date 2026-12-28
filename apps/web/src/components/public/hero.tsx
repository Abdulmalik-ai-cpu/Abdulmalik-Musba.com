import Link from 'next/link';
import type { ReactNode } from 'react';
import { mediaAltText, mediaUrl } from '@/lib/media';
import type { MediaRef } from '@/lib/media';

export interface HeroAction {
  label: string;
  href: string;
  external?: boolean;
}

/**
 * The page opening (§9, §21): name, positioning, portrait and the primary actions. The portrait
 * is optional; without one the text simply occupies the full measure.
 */
export function Hero({
  heading,
  eyebrow,
  intro,
  body,
  portrait,
  actions = [],
  facts,
}: {
  heading: string;
  eyebrow?: string | null;
  intro?: string | null;
  body?: ReactNode;
  portrait?: (MediaRef & { width: number | null; height: number | null }) | null;
  actions?: HeroAction[];
  facts?: ReactNode;
}) {
  const portraitUrl = mediaUrl(portrait);

  return (
    <div className={portraitUrl ? 'hero' : 'hero hero--text-only'}>
      <div className="hero__content">
        <div className="hero__rule" aria-hidden="true" />
        <h1>{heading}</h1>
        {eyebrow ? <p className="hero__eyebrow">{eyebrow}</p> : null}
        {intro ? <p className="hero__intro">{intro}</p> : null}
        {body}

        {actions.length > 0 ? (
          <ul className="hero__actions">
            {actions.map((action) => (
              <li key={action.href + action.label}>
                {action.external ? (
                  <a
                    className="button"
                    href={action.href}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {action.label}
                  </a>
                ) : (
                  <Link className="button" href={action.href}>
                    {action.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {facts ? <div className="hero__facts">{facts}</div> : null}
      </div>

      {portrait && portraitUrl ? (
        <img
          className="hero__portrait"
          src={portraitUrl}
          alt={mediaAltText(portrait, heading)}
          width={portrait.width ?? 640}
          height={portrait.height ?? 800}
          decoding="async"
        />
      ) : null}
    </div>
  );
}
