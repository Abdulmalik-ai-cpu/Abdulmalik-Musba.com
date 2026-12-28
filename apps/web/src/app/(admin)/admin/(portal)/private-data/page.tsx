import { getDefaultPool, getPrivatePersonalData } from '@portfolio/database';
import { getAdminPageSession } from '@/lib/security/page-session';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PrivateDataForm } from './private-data-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Private data',
  robots: { index: false, follow: false },
};

/**
 * The private record (§112). Structurally separate from the public identity: no public route
 * reads this table, and this page requires an admin session.
 */
export default async function AdminPrivateDataPage() {
  const session = await getAdminPageSession();
  if (!session) redirect('/admin/login');

  const data = await getPrivatePersonalData(getDefaultPool());

  return (
    <div className="admin-stack">
      <section>
        <h1>Private data</h1>
        <p className="muted">
          Stored in its own table with no public reader. It never appears on the website, in the
          public API, in exports or in the audit metadata.
        </p>
        <PrivateDataForm
          initial={{
            legalName: data?.legalName ?? null,
            dateOfBirth: data?.dateOfBirth ?? null,
            phone: data?.phone ?? null,
            postalAddress: data?.postalAddress ?? null,
            emergencyContact: data?.emergencyContact ?? null,
            notes: data?.notes ?? null,
          }}
        />
      </section>
    </div>
  );
}
