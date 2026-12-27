import { NextResponse } from 'next/server';
import { loadIdentity } from '@/lib/identity';

export const dynamic = 'force-dynamic';

/**
 * Purpose-built public identity response (§29 content API, §53, §118).
 * Only public fields are returned: no storage ids beyond the profile reference, no admin data.
 */
export async function GET() {
  const result = await loadIdentity();

  if (result.status !== 'ready') {
    const error =
      result.status === 'not-configured'
        ? 'content_source_not_configured'
        : 'content_source_unavailable';

    return NextResponse.json({ error }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const { identity } = result;

  if (!identity) {
    return NextResponse.json(
      { data: null, published: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { person, shortBiography, longBiography, languages, externalProfiles } = identity;

  return NextResponse.json(
    {
      data: {
        person: {
          fullName: person.fullName,
          displayName: person.displayName,
          professionalTitle: person.professionalTitle,
          shortIntro: person.shortIntro,
          location: person.locationText,
          nationality: person.nationalityText,
          pronouns: person.pronouns,
          contactEmail: person.contactEmail,
          lastUpdated: person.updatedAt,
        },
        biographies: { short: shortBiography, long: longBiography },
        languages,
        profiles: externalProfiles.map((profile) => ({
          kind: profile.kind,
          url: profile.url,
          label: profile.label,
          handle: profile.handle,
          isPrimary: profile.isPrimary,
        })),
      },
      published: true,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    },
  );
}
