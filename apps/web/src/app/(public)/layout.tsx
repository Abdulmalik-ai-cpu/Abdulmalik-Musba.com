import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { CSSProperties, ReactNode } from 'react';
import { SiteFooter } from '@/components/public/site-footer';
import { SiteHeader } from '@/components/public/site-header';
import { publicMediaUrl } from '@/lib/media';
import { publicCopy } from '@/lib/public-copy';
import { siteOrigin } from '@/lib/public-seo';
import { loadPublicShell } from '@/lib/public-site';
import './public.css';

/**
 * Public pages are rendered per request: content, menus and the maintenance switch live in the
 * database, and a stale page is a bigger failure than the cost of one query per view (§20).
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const shell = await loadPublicShell();
  const icons = shell.faviconMediaId ? { icon: publicMediaUrl(shell.faviconMediaId) } : undefined;
  const share = shell.shareMediaId ? publicMediaUrl(shell.shareMediaId) : undefined;

  const indexable = shell.robotsPolicy === 'INDEX' && !shell.maintenance.enabled;

  return {
    metadataBase: new URL(siteOrigin()),
    description: shell.description ?? shell.tagline ?? undefined,
    icons,
    robots: { index: indexable, follow: indexable },
    openGraph: {
      siteName: shell.siteName,
      title: shell.siteName,
      description: shell.description ?? shell.tagline ?? undefined,
      images: share ? [{ url: share }] : undefined,
    },
  };
}

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const shell = await loadPublicShell();
  const requestHeaders = await headers();
  const currentPath = requestHeaders.get('x-pathname');
  const year = new Date().getUTCFullYear();

  // The accent colour is a stored setting; it overrides the palette token without inventing one.
  const themeStyle = shell.themeAccent
    ? ({ '--color-accent': shell.themeAccent } as CSSProperties)
    : undefined;

  return (
    <div className="site" style={themeStyle}>
      <a className="skip-link" href="#main">
        {publicCopy.skipToContent}
      </a>

      <SiteHeader
        siteName={shell.siteName}
        tagline={shell.tagline}
        logoUrl={shell.logoMediaId ? publicMediaUrl(shell.logoMediaId) : null}
        navigation={shell.navigation}
        currentPath={currentPath}
      />

      <main id="main" className="container site-main" tabIndex={-1}>
        {shell.maintenance.enabled ? (
          <div className="empty-state" role="status">
            <h1>{publicCopy.errors.maintenanceHeading}</h1>
            <p className="muted">
              {shell.maintenance.message ?? publicCopy.errors.maintenanceBody}
            </p>
          </div>
        ) : (
          children
        )}
      </main>

      <SiteFooter
        groups={{
          quick: shell.footer.quick,
          legal: shell.footer.legal,
          contact: shell.footer.contact,
          social: shell.footer.social,
        }}
        copyrightText={shell.footer.copyrightText ?? `© ${year} ${shell.siteName}`}
        note={shell.footer.note}
      />
    </div>
  );
}
