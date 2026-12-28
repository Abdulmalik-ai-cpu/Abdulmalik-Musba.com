import { publicCopy } from '@/lib/public-copy';
import { SiteNav, type NavItem } from './site-nav';

const GROUP_KEYS = ['quick', 'legal', 'contact', 'social'] as const;

export interface FooterGroups {
  quick: NavItem[];
  legal: NavItem[];
  contact: NavItem[];
  social: NavItem[];
}

/**
 * Site footer (§20, §110). Every group is configuration; empty groups render nothing rather than
 * a heading over an empty list.
 */
export function SiteFooter({
  groups,
  copyrightText,
  note,
}: {
  groups: FooterGroups;
  copyrightText: string;
  note: string | null;
}) {
  const visible = GROUP_KEYS.map((key) => ({
    label: publicCopy.footerGroups[key],
    items: groups[key],
  })).filter((group) => group.items.length > 0);

  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        {visible.length > 0 ? (
          <div className="site-footer__nav">
            {visible.map((group) => (
              <div key={group.label} className="site-footer__group">
                <h2 className="site-footer__heading">{group.label}</h2>
                <SiteNav items={group.items} label={group.label} />
              </div>
            ))}
          </div>
        ) : null}

        <div className="site-footer__legal">
          <p className="small muted">{copyrightText}</p>
          {note ? <p className="small muted">{note}</p> : null}
        </div>
      </div>
    </footer>
  );
}
