import { loadPublicShell } from '@/lib/public-site';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

export const dynamic = 'force-dynamic';

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const shell = await loadPublicShell();
  const year = new Date().getUTCFullYear();

  // The accent colour is a stored setting; it overrides the palette token without inventing one.
  const themeStyle = shell.themeAccent
    ? ({ '--color-accent': shell.themeAccent } as CSSProperties)
    : undefined;

  return (
    <div className="page" style={themeStyle}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="page__header">
        <div className="page__inner">
          <Link className="site-name" href="/">
            {shell.siteName}
          </Link>
          {shell.tagline ? <p className="small muted">{shell.tagline}</p> : null}

          {shell.navigation.length > 0 ? (
            <nav aria-label="Primary">
              <ul className="link-list" style={{ margin: 0 }}>
                {shell.navigation.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.destination}
                      target={item.opensInNewTab ? '_blank' : undefined}
                      rel={item.isExternal ? 'noopener noreferrer' : undefined}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </header>

      <main id="main" className="page__inner">
        {shell.maintenance.enabled ? (
          <section className="empty-state" aria-labelledby="maintenance">
            <h1 id="maintenance">Be right back</h1>
            <p className="muted">{shell.maintenance.message ?? 'The site is being updated.'}</p>
          </section>
        ) : (
          children
        )}
      </main>

      <footer className="page__footer">
        <div className="page__inner small muted">
          {[
            { label: 'Quick links', items: shell.footer.quick },
            { label: 'Legal', items: shell.footer.legal },
            { label: 'Contact', items: shell.footer.contact },
            { label: 'Elsewhere', items: shell.footer.social },
          ]
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <nav
                key={group.label}
                aria-label={group.label}
                style={{ marginBottom: 'var(--space-xs)' }}
              >
                <ul className="link-list" style={{ margin: 0 }}>
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <a
                        href={item.destination}
                        target={item.opensInNewTab ? '_blank' : undefined}
                        rel={item.isExternal ? 'me noopener noreferrer' : undefined}
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}

          <span>{shell.footer.copyrightText ?? `© ${year} ${shell.siteName}`}</span>
          {shell.footer.note ? <p>{shell.footer.note}</p> : null}
        </div>
      </footer>
    </div>
  );
}
