import type { JsonLd } from '@/lib/structured-data';

/**
 * Renders JSON-LD for crawlers (§26, §90). The payload is generated from page data, never from
 * user input as raw markup, and `<` is escaped so a stored title cannot close the script tag.
 */
export function StructuredData({ data }: { data: JsonLd | readonly JsonLd[] }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
