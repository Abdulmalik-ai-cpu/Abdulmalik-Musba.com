import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageSections } from '@/components/public/page-sections';
import { PageHeader } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { StructuredData } from '@/components/public/structured-data';
import { loadPageBySlug } from '@/lib/public-page';
import { publicCopy } from '@/lib/public-copy';
import { absoluteUrl, pageMetadata } from '@/lib/seo';
import { breadcrumbSchema } from '@/lib/structured-data';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadPageBySlug(slug).catch(() => null);

  if (!result) return {};

  return pageMetadata({
    path: `/pages/${result.page.slug}`,
    title: result.page.title,
    description: result.page.heroSubheading,
  });
}

/**
 * Owner-created pages (§21). They use the same section renderer as the homepage, so a new page
 * never needs new components or code.
 */
export default async function CustomPage(props: { params: Params }) {
  const { slug } = await props.params;

  let result: Awaited<ReturnType<typeof loadPageBySlug>>;
  try {
    result = await loadPageBySlug(slug);
  } catch {
    return <ContentUnavailable />;
  }

  if (!result) notFound();

  return (
    <>
      <StructuredData
        data={breadcrumbSchema([
          { name: publicCopy.labels.home, url: absoluteUrl('/') },
          { name: result.page.title, url: absoluteUrl(`/pages/${result.page.slug}`) },
        ])}
      />
      <PageHeader title={result.page.title} intro={result.page.heroSubheading} />
      <PageSections sections={result.sections} />
    </>
  );
}
