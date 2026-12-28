import { getDefaultPool, getSiteSetting } from '@portfolio/database';
import { SettingsForm } from '@/components/admin/settings-form';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function SettingsPage() {
  const settings = await getSiteSetting(getDefaultPool());

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Settings
        </p>
        <h1>Settings and theme</h1>
        <p className="muted">
          Site-wide configuration. The public site reads these values directly; nothing here is
          decorative.
        </p>
      </section>

      <section className="panel">
        <SettingsForm settings={settings} />
        <p className="small muted">Last changed {settings.updatedAt}</p>
      </section>

      <section className="panel">
        <h2>Where these values appear</h2>
        <ul>
          <li>Site name and tagline: page titles and the header of every public page.</li>
          <li>Copyright text: the footer.</li>
          <li>Search engines: the robots policy of the public site.</li>
          <li>Maintenance mode: the public site shows the message instead of content.</li>
        </ul>
      </section>
    </>
  );
}
