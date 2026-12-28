import { getDefaultPool, listMedia } from '@portfolio/database';
import { MediaCard } from '@/components/admin/media-card';
import { MediaUploader } from '@/components/admin/media-uploader';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function MediaLibraryPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const search = typeof query.search === 'string' ? query.search : undefined;
  const kind = typeof query.kind === 'string' && query.kind ? query.kind : undefined;
  const page = typeof query.page === 'string' ? Number(query.page) : 1;

  const result = await listMedia(getDefaultPool(), {
    search,
    kind,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: 24,
  });

  const pageCount = Math.max(Math.ceil(result.total / result.pageSize), 1);

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Media
        </p>
        <h1>Media library</h1>
        <p className="muted">
          One place for images and files (§15). Files are stored through the storage port and served
          from a generated address, never from a predictable path.
        </p>
      </section>

      <section className="panel">
        <h2>Upload</h2>
        <MediaUploader />
      </section>

      <form className="toolbar" action="/admin/media" method="get" role="search">
        <label className="field">
          Search
          <input type="search" name="search" defaultValue={search ?? ''} maxLength={200} />
        </label>
        <label className="field">
          Kind
          <select name="kind" defaultValue={kind ?? ''}>
            <option value="">All</option>
            {['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'ARCHIVE', 'OTHER'].map((value) => (
              <option key={value} value={value}>
                {value.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <button className="button button--quiet" type="submit">
          Filter
        </button>
      </form>

      {result.rows.length === 0 ? (
        <p className="empty-state">No assets yet. Upload the first one above.</p>
      ) : (
        <div className="media-grid">
          {result.rows.map((asset) => (
            <MediaCard key={asset.id} asset={asset} />
          ))}
        </div>
      )}

      <div className="pagination">
        <span className="small muted">
          {result.total} asset{result.total === 1 ? '' : 's'} · page {result.page} of {pageCount}
        </span>
        {result.page > 1 && (
          <Link href={`/admin/media?page=${result.page - 1}${kind ? `&kind=${kind}` : ''}`}>
            Previous
          </Link>
        )}
        {result.page < pageCount && (
          <Link href={`/admin/media?page=${result.page + 1}${kind ? `&kind=${kind}` : ''}`}>
            Next
          </Link>
        )}
      </div>
    </>
  );
}
