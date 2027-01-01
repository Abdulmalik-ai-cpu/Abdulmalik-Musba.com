import 'server-only';

import { getServerEnv } from '@portfolio/config';
import {
  getDefaultPool,
  getPublicNavigation,
  getSiteSetting,
  type PublicNavigation,
  type SiteSetting,
} from '@portfolio/database';
import type { SiteSection } from '@portfolio/domain';
import { cache } from 'react';
import { cachedPublic } from '@/lib/public-cache';
import { analyticsEnabled } from '@/lib/integrations';
import { isSectionEnabled, loadSectionSwitches } from '@/lib/public-content';
import { filterEnabledNavigation } from '@/lib/public-nav';

export interface PublicShell {
  /** False when there is no database, or it cannot be read: the site then falls back to defaults. */
  connected: boolean;
  siteName: string;
  tagline: string | null;
  description: string | null;
  logoMediaId: string | null;
  faviconMediaId: string | null;
  shareMediaId: string | null;
  navigation: PublicNavigation['primary'];
  footer: {
    quick: PublicNavigation['footerQuick'];
    legal: PublicNavigation['footerLegal'];
    contact: PublicNavigation['footerContact'];
    social: PublicNavigation['footerSocial'];
    copyrightText: string | null;
    note: string | null;
    contactEmail: string | null;
  };
  maintenance: { enabled: boolean; message: string | null };
  themeAccent: string | null;
  robotsPolicy: SiteSetting['robotsPolicy'];
  analyticsEnabled: boolean;
}

const EMPTY_MENUS: PublicNavigation = {
  primary: [],
  footerQuick: [],
  footerLegal: [],
  footerContact: [],
  footerSocial: [],
};

const loadNavigation = cachedPublic(['public-navigation'], async (): Promise<PublicNavigation> => {
  try {
    return await getPublicNavigation(getDefaultPool());
  } catch {
    return EMPTY_MENUS;
  }
});

const loadSettings = cachedPublic(['public-settings'], async (): Promise<SiteSetting | null> => {
  try {
    return await getSiteSetting(getDefaultPool());
  } catch {
    return null;
  }
});

/**
 * The header, footer and site identity are configuration (§20, §22, §109, §110). Menu entries
 * that point at a switched-off section are removed here, once, so no page can link to a section
 * that is not published (§107).
 *
 * Navigation and settings load independently: a missing settings row must not hide real menus.
 *
 * The shell is read by the layout, the metadata export and pages that need the site name, so it
 * carries two cache layers: `cachedPublic` across requests, `cache` inside a single render.
 */
export const loadPublicShell = cache(
  cachedPublic(['public-shell'], async (): Promise<PublicShell> => {
    const env = getServerEnv();
    const [navigation, settings, switches, analytics] = await Promise.all([
      loadNavigation(),
      loadSettings(),
      loadSectionSwitches(),
      analyticsEnabled(),
    ]);

    const enabled = (section: SiteSection) => isSectionEnabled(switches, section);

    return {
      connected: settings !== null,
      siteName: settings?.siteName ?? env.SITE_NAME,
      tagline: settings?.tagline ?? null,
      description: settings?.description ?? null,
      logoMediaId: settings?.logoMediaId ?? null,
      faviconMediaId: settings?.faviconMediaId ?? null,
      shareMediaId: settings?.shareMediaId ?? null,
      navigation: filterEnabledNavigation(navigation.primary, enabled),
      footer: {
        quick: filterEnabledNavigation(navigation.footerQuick, enabled),
        legal: filterEnabledNavigation(navigation.footerLegal, enabled),
        contact: filterEnabledNavigation(navigation.footerContact, enabled),
        social: filterEnabledNavigation(navigation.footerSocial, enabled),
        copyrightText: settings?.copyrightText ?? null,
        note: settings?.footerNote ?? null,
        contactEmail: settings?.contactEmail ?? null,
      },
      maintenance: {
        enabled: settings?.maintenanceMode ?? false,
        message: settings?.maintenanceMessage ?? null,
      },
      themeAccent: settings?.themeAccent ?? null,
      robotsPolicy: settings?.robotsPolicy ?? 'INDEX',
      analyticsEnabled: analytics,
    };
  }),
);
