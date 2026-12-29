import type { Metadata } from 'next';
import { ContactPanel } from '@/components/public/contact-panel';
import { JsonLd } from '@/components/public/json-ld';
import { PageHeader } from '@/components/public/primitives';
import { ContentUnavailable, NoIdentity, NotConnected } from '@/components/public/states';
import { loadIdentity } from '@/lib/identity';
import { publicCopy } from '@/lib/public-copy';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata, siteOrigin } from '@/lib/public-seo';
import { personSchema } from '@/lib/structured-data';
import { loadPublicShell } from '@/lib/public-site';

export async function generateMetadata(): Promise<Metadata> {
  const identity = await loadIdentity().catch(() => null);
  const person = identity?.status === 'ready' ? identity.identity?.person : null;

  return pageMetadata({
    title: publicCopy.sections.contact,
    description: person?.shortIntro ?? null,
    path: '/contact',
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
      <JsonLd data={personSchema(result.identity, siteOrigin())} />
      <PageHeader title={publicCopy.sections.contact} intro={person.shortIntro} />

      <ContactPanel email={email} profiles={externalProfiles} links={links} />
    </>
  );
}
