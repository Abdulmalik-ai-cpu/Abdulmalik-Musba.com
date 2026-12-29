import { getServerEnv } from '@portfolio/config';
import type { Metadata } from 'next';
import { ContactPanel } from '@/components/public/contact-panel';
import { PageHeader } from '@/components/public/primitives';
import { ContentUnavailable, NoIdentity, NotConnected } from '@/components/public/states';
import { loadIdentity } from '@/lib/identity';
import { publicCopy } from '@/lib/public-copy';
import { requireSection } from '@/lib/public-guard';
import { loadPublicShell } from '@/lib/public-site';
import { pageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: '/contact',
    title: publicCopy.sections.contact,
    description: null,
  });
}

export default async function ContactPage() {
  await requireSection('CONTACT');

  const [result, shell] = await Promise.all([loadIdentity(), loadPublicShell()]);

  if (result.status === 'not-configured') return <NotConnected />;
  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.identity) return <NoIdentity />;

  const { person, externalProfiles } = result.identity;
  const email = person.contactEmail ?? shell.footer.contactEmail;
  // The menu links are configured once; a link back to this page adds nothing here.
  const links = shell.footer.contact.filter((item) => item.destination !== '/contact');

  return (
    <>
      <PageHeader title={publicCopy.sections.contact} intro={person.shortIntro} />

      <ContactPanel
        email={email}
        profiles={externalProfiles}
        links={links}
        turnstileSiteKey={getServerEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null}
      />
    </>
  );
}
