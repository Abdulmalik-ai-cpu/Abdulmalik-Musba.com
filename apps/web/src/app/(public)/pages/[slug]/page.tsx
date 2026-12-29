import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageSections } from '@/components/public/page-sections';
import { PageHeader } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { loadPageBySlug } from '@/lib/public-page';
import { pageMetadata } from '@/lib/public-seo';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadPageBySlug(slug).catch(() => null);

  if (!result) {
    return pageMetadata({ title: 'Page', path: '/pages', noIndex: true });
  }

  return pageMetadata({
    title: result.page.seoTitle ?? result.page.title,
    description: result.page.seoDescription ?? result.page.heroSubheading ?? result.page.summary,
    path: `/pages/${result.page.slug}`,
    robotsPolicy: result.page.robotsPolicy,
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
      <PageHeader title={result.page.title} intro={result.page.heroSubheading} />
      <PageSections sections={result.sections} />
    </>
  );
}
