import Link from 'next/link';
import { SiteNav, type NavItem } from './site-nav';

/**
 * Site header (§20, §22). The brand, tagline and menu are configuration; when the database is
 * unreachable the header still renders the site name and no invented links.
 */
export function SiteHeader({
  siteName,
  tagline,
  logoUrl,
  navigation,
  currentPath,
}: {
  siteName: string;
  tagline: string | null;
  logoUrl: string | null;
  navigation: readonly NavItem[];
  currentPath: string | null;
}) {
  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <div className="site-header__brand">
          <Link className="site-brand" href="/">
            {logoUrl ? (
              <img className="site-brand__logo" src={logoUrl} alt="" width={40} height={40} />
            ) : null}
            <span className="site-brand__name">{siteName}</span>
          </Link>
          {tagline ? <p className="site-brand__tagline">{tagline}</p> : null}
        </div>

        <SiteNav items={navigation} ariaCurrent={currentPath} />
      </div>
    </header>
  );
}
