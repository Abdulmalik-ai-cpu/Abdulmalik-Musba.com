import { isContentEntity } from '@portfolio/database';
import { entityUi } from '@/lib/admin/registry';
import { EntityForm } from '@/components/admin/entity-form';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

interface PageProps {
  params: Promise<{ entity: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NewContentPage({ params, searchParams }: PageProps) {
  const { entity } = await params;
  if (!isContentEntity(entity)) notFound();

  const ui = entityUi[entity];
  const query = await searchParams;
  const parentId = typeof query.pageId === 'string' ? query.pageId : null;
  const prefill: Record<string, unknown> = {};
  if (typeof query.kind === 'string') prefill.kind = query.kind;
  if (typeof query.menu === 'string') prefill.menu = query.menu;
  const backHref = parentId ? `/admin/content/page/${parentId}` : `/admin/content/${entity}`;

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / <Link href={backHref}>Back</Link>
        </p>
        <h1>New {ui.label.toLowerCase()}</h1>
        <p className="muted">{ui.description}</p>
      </section>

      <section className="panel">
        <EntityForm
          entity={entity}
          parentId={parentId}
          record={Object.keys(prefill).length > 0 ? prefill : undefined}
        />
      </section>
    </>
  );
}
