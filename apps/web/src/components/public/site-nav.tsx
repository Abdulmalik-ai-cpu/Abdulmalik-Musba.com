import Link from 'next/link';
import { publicCopy } from '@/lib/public-copy';

export interface NavItem {
  id: string;
  label: string;
  destination: string;
  isExternal: boolean;
  opensInNewTab: boolean;
}

/**
 * Primary navigation (§9, §109). Destinations come from the menu the owner maintains; items that
 * point at a switched-off section are removed before they reach the component (§107).
 */
export function SiteNav({
  items,
  label = publicCopy.primaryNavigation,
  ariaCurrent,
}: {
  items: readonly NavItem[];
  label?: string;
  ariaCurrent?: string | null;
}) {
  if (items.length === 0) return null;

  return (
    <nav className="site-nav" aria-label={label}>
      <ul className="site-nav__list">
        {items.map((item) => {
          const current =
            typeof ariaCurrent === 'string' &&
            item.destination.startsWith('/') &&
            (item.destination === ariaCurrent ||
              (item.destination !== '/' && ariaCurrent.startsWith(`${item.destination}/`)));
          const content = current ? (
            <span aria-current="page">{item.label}</span>
          ) : item.isExternal || item.opensInNewTab ? (
            <a
              href={item.destination}
              target={item.opensInNewTab ? '_blank' : undefined}
              rel="noopener noreferrer"
            >
              {item.label}
            </a>
          ) : (
            <Link href={item.destination}>{item.label}</Link>
          );

          return (
            <li key={item.id} className="site-nav__item">
              {content}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
