import type { Metadata } from 'next';
import { RecoverForm } from './recover-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Recover access',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminRecoverPage() {
  return <RecoverForm />;
}
