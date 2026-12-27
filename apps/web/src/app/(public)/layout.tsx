import { getServerEnv, listNavigationSections } from '@portfolio/config';
import Link from 'next/link';
import type { ReactNode } from 'react';

export default function PublicLayout({ children }: { children: ReactNode }) {
  const env = getServerEnv();
  const navigation = listNavigationSections();
  const year = new Date().getUTCFullYear();

  return (
    <div className="page">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="page__header">
        <div className="page__inner">
          <Link className="site-name" href="/">
            {env.SITE_NAME}
          </Link>

          {navigation.length > 1 ? (
            <nav aria-label="Primary" style={{ marginTop: 'var(--space-xs)' }}>
              <ul className="link-list" style={{ margin: 0 }}>
                {navigation.map((section) => (
                  <li key={section.key}>
                    <Link href={section.path}>{section.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </header>

      <main id="main" className="page__inner">
        {children}
      </main>

      <footer className="page__footer">
        <div className="page__inner small muted">
          <span>
            © {year} {env.SITE_NAME}
          </span>
        </div>
      </footer>
    </div>
  );
}
