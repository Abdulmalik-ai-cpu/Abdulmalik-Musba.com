import { getDefaultPool } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Options for the reference pickers. Each source is a fixed table and label column from this
 * map, so a request cannot point the query at another table (§57).
 */
const REFERENCE_SOURCES = {
  organization: { table: 'organization', label: 'name', order: 'name' },
  role: { table: 'role', label: 'title', order: 'title' },
  skill: { table: 'skill', label: 'name', order: 'name' },
  skill_category: { table: 'skill_category', label: 'name', order: 'name' },
  research_area: { table: 'research_area', label: 'name', order: 'name' },
  research_project: { table: 'research_project', label: 'title', order: 'title' },
  publication: { table: 'publication', label: 'title', order: 'title' },
  project: { table: 'project', label: 'title', order: 'title' },
  document: { table: 'document', label: 'title', order: 'title' },
  person: { table: 'person', label: 'full_name', order: 'full_name' },
  media: { table: 'media_asset', label: 'coalesce(title, file_name)', order: 'created_at desc' },
  taxonomy: {
    table: 'taxonomy_term',
    label: "vocabulary::text || ' · ' || name",
    order: 'vocabulary, name',
  },
} as const;

type ReferenceKind = keyof typeof REFERENCE_SOURCES;

export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') ?? '';
  if (!Object.hasOwn(REFERENCE_SOURCES, kind)) {
    return errorResponse(400, 'invalid_request', { problems: ['Unknown reference kind.'] });
  }

  const source = REFERENCE_SOURCES[kind as ReferenceKind];
  const search = (url.searchParams.get('search') ?? '').trim();

  const result = await getDefaultPool().query<{ id: string; label: string }>(
    `select id, ${source.label} as label
       from ${source.table}
      where deleted_at is null
        and ($1 = '' or ${source.label} ilike $2)
      order by ${source.order}
      limit 50`,
    [search, `%${search}%`],
  );

  return jsonResponse({ data: result.rows });
}
