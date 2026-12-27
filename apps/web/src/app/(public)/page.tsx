import { formatMonthYear } from '@portfolio/utilities';
import type { Metadata } from 'next';
import { loadIdentity, resolvePublicMediaUrl } from '@/lib/identity';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export default async function HomePage() {
  const result = await loadIdentity();

  if (result.status === 'not-configured') {
    return (
      <section className="empty-state" aria-labelledby="not-connected">
        <h1 id="not-connected">This portfolio is not connected yet</h1>
        <p className="muted">
          The website has no content source configured. Nothing is shown rather than showing
          placeholder content.
        </p>
      </section>
    );
  }

  if (result.status === 'unavailable') {
    return (
      <section className="empty-state" aria-labelledby="content-unavailable">
        <h1 id="content-unavailable">Content is temporarily unavailable</h1>
        <p className="muted">
          The content source cannot be read right now. Nothing is shown rather than showing
          out-of-date or placeholder content.
        </p>
      </section>
    );
  }

  const { identity } = result;

  if (!identity) {
    return (
      <section className="empty-state" aria-labelledby="empty-identity">
        <h1 id="empty-identity">No published identity yet</h1>
        <p className="muted">
          The owner has not published their identity. This page stays empty until real details are
          entered; it never displays sample content.
        </p>
      </section>
    );
  }

  const { person, shortBiography, externalProfiles, languages } = identity;
  const portraitUrl = person.profileMedia ? resolvePublicMediaUrl(person.profileMedia) : null;
  const displayName = person.displayName ?? person.fullName;

  return (
    <article>
      <div className="hero">
        <div className="hero__content">
          <div className="accent-rule" aria-hidden="true" />
          <h1>{displayName}</h1>

          {person.professionalTitle ? (
            <p className="hero__eyebrow">{person.professionalTitle}</p>
          ) : null}

          {person.shortIntro ? <p className="hero__intro">{person.shortIntro}</p> : null}

          {shortBiography ? <p>{shortBiography}</p> : null}

          <dl
            className="small muted"
            style={{ display: 'flex', gap: 'var(--space-m)', flexWrap: 'wrap' }}
          >
            {person.locationText ? (
              <div>
                <dt style={{ fontWeight: 600 }}>Based in</dt>
                <dd style={{ margin: 0 }}>{person.locationText}</dd>
              </div>
            ) : null}
            {person.nationalityText ? (
              <div>
                <dt style={{ fontWeight: 600 }}>Nationality</dt>
                <dd style={{ margin: 0 }}>{person.nationalityText}</dd>
              </div>
            ) : null}
            {languages.length > 0 ? (
              <div>
                <dt style={{ fontWeight: 600 }}>Languages</dt>
                <dd style={{ margin: 0 }}>
                  {languages.map((language) => language.label ?? language.languageCode).join(', ')}
                </dd>
              </div>
            ) : null}
          </dl>

          {externalProfiles.length > 0 ? (
            <ul className="link-list" aria-label="Professional profiles">
              {externalProfiles.map((profile) => (
                <li key={profile.id}>
                  <a href={profile.url} rel="me noopener noreferrer" target="_blank">
                    {profile.label ?? profile.handle ?? profile.kind.replaceAll('_', ' ')}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}

          {person.contactEmail ? (
            <p style={{ marginTop: 'var(--space-m)' }}>
              <a href={`mailto:${person.contactEmail}`}>{person.contactEmail}</a>
            </p>
          ) : null}
        </div>

        {portraitUrl && person.profileMedia ? (
          <img
            className="hero__portrait"
            src={portraitUrl}
            alt={person.profileMedia.altText ?? `Portrait of ${displayName}`}
            width={person.profileMedia.width ?? 640}
            height={person.profileMedia.height ?? 800}
            decoding="async"
          />
        ) : null}
      </div>

      <p className="small muted">
        Identity last updated {formatMonthYear(person.updatedAt.slice(0, 10))}.
      </p>
    </article>
  );
}
