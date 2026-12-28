import { getAdminProfile, getDefaultPool } from '@portfolio/database';
import { PersonForm } from '@/components/admin/profile-forms';
import { BiographyEditor } from '@/components/admin/biography-editor';
import { ExternalProfileList, LanguageList } from '@/components/admin/profile-lists';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ProfilePage() {
  const profile = await getAdminProfile(getDefaultPool());

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Profile
        </p>
        <h1>Profile and biography</h1>
        <p className="muted">
          The canonical identity (§8). It is stored once and read by every public page, so a change
          here changes the whole site.
        </p>
      </section>

      <section className="panel">
        <h2>Identity</h2>
        {profile.person === null && (
          <p className="notice">
            No identity exists yet. Fill in the name and save; nothing is invented for you (§80).
          </p>
        )}
        <PersonForm person={profile.person} />
      </section>

      <section className="panel" id="biography">
        <h2>Biography</h2>
        <p className="muted small">
          Every save adds a version. Previous versions stay readable and are never overwritten
          (§88).
        </p>
        <BiographyEditor versions={profile.biographies} />
      </section>

      <section className="panel">
        <h2>Languages</h2>
        <LanguageList languages={profile.languages} />
      </section>

      <section className="panel">
        <h2>Social and professional profiles</h2>
        <ExternalProfileList profiles={profile.profiles} />
        <p className="small">
          More profile links can be attached to individual records as external links.
        </p>
      </section>
    </>
  );
}
