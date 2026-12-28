import { getAdminPageSession } from '@/lib/security/page-session';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  robots: { index: false, follow: false, nocache: true },
};

/** Login is the only page under /admin that works without a session (§34). */
export default async function AdminLoginPage() {
  if (await getAdminPageSession()) redirect('/admin');
  return <LoginForm />;
}
