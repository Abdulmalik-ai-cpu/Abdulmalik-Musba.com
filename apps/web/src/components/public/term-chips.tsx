import type { TaxonomyTerm } from '@portfolio/domain';
import Link from 'next/link';
import { termSearchHref } from '@/lib/public-links';

/**
 * Tags, topics, technologies and industries are browsable (§18). A chip is a link into search
 * rather than a separate landing page, so the vocabulary has one stable URL family (§50, §51).
 */
export function TermChips({ terms, label }: { terms: readonly TaxonomyTerm[]; label: string }) {
  if (terms.length === 0) return null;

  return (
    <ul className="tag-list" aria-label={label}>
      {terms.map((term) => (
        <li key={term.id} className="tag">
          <Link href={termSearchHref(term.slug)} rel="tag">
            {term.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
