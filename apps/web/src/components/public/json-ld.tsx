import { headers } from 'next/headers';
import type { JsonLdObject } from '@/lib/structured-data';

/**
 * Structured data (§26). The nonce keeps the block compatible with the strict script policy the
 * middleware sets; JSON is escaped so a title containing markup cannot close the script element.
 */
export async function JsonLd({ data }: { data: JsonLdObject | JsonLdObject[] | null }) {
  if (!data) return null;

  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const payload = JSON.stringify(data).replace(/</g, '\\u003c');

  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: payload }}
    />
  );
}
