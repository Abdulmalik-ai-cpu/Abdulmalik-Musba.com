import Link from 'next/link';
import { PageHeader } from '@/components/public/primitives';
import { publicCopy } from '@/lib/public-copy';

export default function PublicNotFound() {
  return (
    <>
      <PageHeader
        title={publicCopy.errors.notFoundHeading}
        intro={publicCopy.errors.notFoundBody}
      />
      <p className="section__cta">
        <Link className="button" href="/">
          {publicCopy.labels.home}
        </Link>
      </p>
    </>
  );
}
