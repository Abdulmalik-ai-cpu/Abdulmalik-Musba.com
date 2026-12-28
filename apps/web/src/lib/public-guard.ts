import 'server-only';

import type { SiteSection } from '@portfolio/domain';
import { notFound } from 'next/navigation';
import { isSectionEnabled, loadSectionSwitches } from '@/lib/public-content';

/**
 * A switched-off section has no public page (§107). It is not in the menu, and reaching it
 * directly answers 404 rather than an empty shell or a half-built page.
 */
export async function requireSection(section: SiteSection): Promise<void> {
  const switches = await loadSectionSwitches();
  if (!isSectionEnabled(switches, section)) notFound();
}
