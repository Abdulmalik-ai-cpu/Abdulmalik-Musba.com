import type { ExternalProfile } from '@portfolio/domain';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { EmptyState } from './primitives';

export interface ContactLink {
  id: string;
  label: string;
  destination: string;
  isExternal: boolean;
  opensInNewTab: boolean;
}

/**
 * Contact information (§9 Contact). Until the contact form ships, the page offers the channels
 * the owner actually published: a mail address and their professional profiles. Nothing here is
 * a placeholder, and there is no form that silently discards messages.
 */
export function ContactPanel({
  email,
  profiles,
  links = [],
  message,
}: {
  email: string | null;
  profiles: readonly ExternalProfile[];
  links?: readonly ContactLink[];
  message?: string | null;
}) {
  if (!email && profiles.length === 0 && links.length === 0) {
    return (
      <EmptyState heading={publicCopy.empty.contact.heading} body={publicCopy.empty.contact.body} />
    );
  }

  const hasChannels = profiles.length > 0 || links.length > 0;

  return (
    <div className="contact-panel">
      {message ? <p className="contact-panel__message">{message}</p> : null}

      {email ? (
        <p className="contact-panel__email">
          <span className="contact-panel__label">{publicCopy.labels.email}</span>
          <a className="button" href={`mailto:${email}`}>
            {email}
          </a>
        </p>
      ) : null}

      {hasChannels ? (
        <div className="contact-panel__profiles">
          <h2 className="contact-panel__heading">{publicCopy.labels.elsewhere}</h2>
          <ul className="link-list">
            {profiles.map((profile) => (
              <li key={profile.id}>
                <a href={profile.url} rel="me noopener noreferrer" target="_blank">
                  {profile.label ?? profile.handle ?? valueLabels.externalProfile[profile.kind]}
                </a>
              </li>
            ))}
            {links.map((link) => (
              <li key={link.id}>
                <a
                  href={link.destination}
                  {...(link.isExternal || link.opensInNewTab
                    ? { rel: 'noopener noreferrer', target: '_blank' }
                    : {})}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
