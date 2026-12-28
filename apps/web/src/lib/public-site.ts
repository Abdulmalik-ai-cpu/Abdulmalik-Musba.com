import { getServerEnv } from '@portfolio/config';
import {
  getDefaultPool,
  getPublicNavigation,
  getSiteSetting,
  type PublicNavigation,
  type SiteSetting,
} from '@portfolio/database';

export interface PublicShell {
  /** False when there is no database, or it cannot be read: the site then falls back to defaults. */
  connected: boolean;
  siteName: string;
  tagline: string | null;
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
}

const EMPTY_MENUS: PublicNavigation = {
  primary: [],
  footerQuick: [],
  footerLegal: [],
  footerContact: [],
  footerSocial: [],
};

/**
 * The header and footer are configuration (§109, §110). When the database is not reachable the
 * site still renders, with the environment's site name and no invented links.
 */
export async function loadPublicShell(): Promise<PublicShell> {
  const env = getServerEnv();

  try {
    const db = getDefaultPool();
    const [navigation, settings] = await Promise.all([getPublicNavigation(db), getSiteSetting(db)]);

    return {
      connected: true,
      siteName: settings.siteName ?? env.SITE_NAME,
      tagline: settings.tagline,
      navigation: navigation.primary,
      footer: {
        quick: navigation.footerQuick,
        legal: navigation.footerLegal,
        contact: navigation.footerContact,
        social: navigation.footerSocial,
        copyrightText: settings.copyrightText,
        note: settings.footerNote,
        contactEmail: settings.contactEmail,
      },
      maintenance: { enabled: settings.maintenanceMode, message: settings.maintenanceMessage },
      themeAccent: settings.themeAccent,
      robotsPolicy: settings.robotsPolicy,
    };
  } catch {
    return {
      connected: false,
      siteName: env.SITE_NAME,
      tagline: null,
      navigation: EMPTY_MENUS.primary,
      footer: {
        quick: [],
        legal: [],
        contact: [],
        social: [],
        copyrightText: null,
        note: null,
        contactEmail: null,
      },
      maintenance: { enabled: false, message: null },
      themeAccent: null,
      robotsPolicy: 'INDEX',
    };
  }
}
