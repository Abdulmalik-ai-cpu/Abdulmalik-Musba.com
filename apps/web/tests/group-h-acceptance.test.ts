import { resetEnvCache } from '@portfolio/config';
import {
  getDefaultPool,
  listAuditEntries,
  listMediaLinks,
  searchPublicContent,
} from '@portfolio/database';
import { SESSION_COOKIE_NAME, createSuperAdmin } from '@portfolio/security';
import { NextRequest } from 'next/server';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (load: unknown) => load,
}));

import { POST as loginRoute } from '@/app/api/v1/admin/auth/login/route';
import { GET as dashboardRoute } from '@/app/api/v1/admin/dashboard/route';
import { POST as createEntityRoute } from '@/app/api/v1/admin/content/[entity]/route';
import { PATCH as updateEntityRoute } from '@/app/api/v1/admin/content/[entity]/[id]/route';
import { POST as actionRoute } from '@/app/api/v1/admin/content/[entity]/[id]/action/route';
import { POST as uploadRoute } from '@/app/api/v1/admin/media/uploads/route';
import { POST as linkMediaRoute } from '@/app/api/v1/admin/media/[id]/links/route';
import { GET as adminContactList } from '@/app/api/v1/admin/contact/route';
import { PATCH as adminContactUpdate } from '@/app/api/v1/admin/contact/[id]/route';
import { POST as contactRoute } from '@/app/api/v1/contact/route';
import { GET as settingsGet, PUT as settingsPut } from '@/app/api/v1/admin/settings/route';
import { GET as sectionsGet, PUT as sectionsPut } from '@/app/api/v1/admin/sections/route';
import { GET as mediaRoute } from '@/app/api/v1/media/[id]/route';
import { loadArticle, loadArticles, loadProjectDetail, loadProjects } from '@/lib/public-content';
import { pageMetadata } from '@/lib/seo';
import HomePage from '@/app/(public)/page';
import AboutPage from '@/app/(public)/about/page';
import ProjectsPage from '@/app/(public)/projects/page';
import ProjectDetailPage from '@/app/(public)/projects/[slug]/page';
import ArticlePage from '@/app/(public)/writing/[slug]/page';
import SearchPage from '@/app/(public)/search/page';
import ContactPage from '@/app/(public)/contact/page';
import PreviewPage from '@/app/(admin)/admin/(portal)/preview/[entity]/[id]/page';
import { authServiceOptions } from '@/lib/security/config';
import { testPool, truncateAll } from '../../../packages/database/tests/helpers';

const ORIGIN = 'http://localhost:12000';
const EMAIL = 'acceptance-admin@example.com';
const PASSWORD = 'a-long-passphrase-for-2026';
const CONTACT_EMAIL = 'acceptance@example.com';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const PDF = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');

let pool: Pool;
let token: string;

beforeAll(() => {
  process.env.STORAGE_LOCAL_ROOT = mkdtempSync(path.join(tmpdir(), 'portfolio-h-media-'));
  process.env.CONTACT_RATE_LIMIT_MAX = '100';
  process.env.CONTACT_RATE_LIMIT_WINDOW_MINUTES = '10';
  resetEnvCache();
  pool = testPool();
});

afterAll(async () => {
  delete process.env.CONTACT_RATE_LIMIT_MAX;
  delete process.env.CONTACT_RATE_LIMIT_WINDOW_MINUTES;
  resetEnvCache();
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
  await createSuperAdmin(authServiceOptions(), { email: EMAIL, password: PASSWORD });
  const response = await loginRoute(
    new NextRequest(`${ORIGIN}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    }),
  );
  expect(response.status).toBe(200);
  token = (response.headers.getSetCookie()[0] ?? '')
    .split(`${SESSION_COOKIE_NAME}=`)[1]!
    .split(';')[0]!;
  expect(token).toBeTruthy();
});

function params(entity: string, id = ''): { params: Promise<{ entity: string; id: string }> } {
  return { params: Promise.resolve({ entity, id }) };
}

function jsonRequest(url: string, method: string, body: unknown, cookie = token): NextRequest {
  return new NextRequest(`${ORIGIN}${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
    },
    body: JSON.stringify(body),
  });
}

function readRequest(url: string, cookie = token): NextRequest {
  return new NextRequest(`${ORIGIN}${url}`, {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${cookie}` },
  });
}

async function createContent(
  entity: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await createEntityRoute(
    jsonRequest(`/api/v1/admin/content/${entity}`, 'POST', { values }),
    params(entity),
  );
  expect(response.status, await response.clone().text()).toBe(201);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

async function updateContent(
  entity: string,
  id: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await updateEntityRoute(
    jsonRequest(`/api/v1/admin/content/${entity}/${id}`, 'PATCH', { values }),
    params(entity, id),
  );
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

async function publish(entity: string, id: string): Promise<Record<string, unknown>> {
  const response = await actionRoute(
    jsonRequest(`/api/v1/admin/content/${entity}/${id}/action`, 'POST', { type: 'publish' }),
    params(entity, id),
  );
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

async function upload(
  file: File,
  kind: 'IMAGE' | 'DOCUMENT',
  visibility = 'PUBLIC',
): Promise<Record<string, unknown>> {
  const form = new FormData();
  form.set('file', file);
  form.set('kind', kind);
  form.set('visibility', visibility);
  form.set('altText', 'Acceptance media');
  const response = await uploadRoute(
    new NextRequest(`${ORIGIN}/api/v1/admin/media/uploads`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: `${SESSION_COOKIE_NAME}=${token}` },
      body: form,
    }),
  );
  expect(response.status, await response.clone().text()).toBe(201);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

function contactRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest(`${ORIGIN}/api/v1/contact`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      'x-forwarded-for': '203.0.113.44',
      'user-agent': 'group-h-acceptance',
    },
    body: JSON.stringify(body),
  });
}

async function renderStream(node: React.ReactNode): Promise<string> {
  return new Response(await renderToReadableStream(node)).text();
}

describe('Group H production acceptance', () => {
  it('passes the §133 final acceptance flow from admin login to managed contact', async () => {
    const dashboard = await dashboardRoute(readRequest('/api/v1/admin/dashboard'));
    expect(dashboard.status).toBe(200);
    const dashboardBody = (await dashboard.json()) as {
      data: { health: { database: boolean; schemaReady: boolean }; totals: { drafts: number } };
    };
    expect(dashboardBody.data.health).toMatchObject({ database: true, schemaReady: true });
    expect(dashboardBody.data.totals.drafts).toBe(0);

    const project = await createContent('project', {
      title: 'Acceptance retrieval system',
      slug: 'acceptance-retrieval-system',
      summary: 'A real-content test of the complete publishing path.',
      description: 'The project description is entered through the CMS and rendered publicly.',
      roleTitle: 'Engineer',
      repositoryUrl: 'https://github.com/example/acceptance-retrieval',
      liveUrl: 'https://example.com/acceptance-retrieval',
      startDate: '2026-01-01',
      isCurrent: true,
      status: 'ONGOING',
      visibility: 'PUBLIC',
    });
    const projectId = String(project.id);
    expect(project.publishState).toBe('DRAFT');

    const preview = renderToStaticMarkup(
      await PreviewPage({ params: Promise.resolve({ entity: 'project', id: projectId }) }),
    );
    expect(preview).toContain('Preview of stored draft content');
    expect(preview).toContain('Acceptance retrieval system');

    const image = await upload(
      new File([PNG], 'acceptance-cover.png', { type: 'image/png' }),
      'IMAGE',
    );
    const document = await upload(
      new File([PDF], 'acceptance-notes.pdf', { type: 'application/pdf' }),
      'DOCUMENT',
    );
    expect(image.mediaKind).toBe('IMAGE');
    expect(document.mediaKind).toBe('DOCUMENT');

    const link = await linkMediaRoute(
      jsonRequest(`/api/v1/admin/media/${image.id}/links`, 'POST', {
        ownerEntity: 'project',
        ownerId: projectId,
        role: 'COVER',
      }),
      { params: Promise.resolve({ id: String(image.id) }) },
    );
    expect(link.status).toBe(201);
    expect(await listMediaLinks(pool, 'project', projectId)).toHaveLength(1);

    const research = await createContent('research_project', {
      title: 'Acceptance retrieval research',
      slug: 'acceptance-retrieval-research',
      summary: 'Research linked from the acceptance project.',
      description: 'A published research record used to prove the relationship graph.',
      startDate: '2025-01-01',
      isCurrent: true,
      status: 'ONGOING',
      visibility: 'PUBLIC',
    });
    await publish('research_project', String(research.id));

    const skill = await createContent('skill', {
      name: 'Acceptance TypeScript',
      proficiency: 'ADVANCED',
      visibility: 'PUBLIC',
    });
    await publish('skill', String(skill.id));

    const updated = await updateContent('project', projectId, {
      researchProjectIds: [research.id],
      skillIds: [skill.id],
    });
    expect(updated.researchProjectIds).toEqual([research.id]);
    expect(updated.skillIds).toEqual([skill.id]);

    const published = await publish('project', projectId);
    expect(published.publishState).toBe('PUBLISHED');

    const publicList = await loadProjects();
    expect(publicList.status).toBe('ready');
    if (publicList.status !== 'ready') throw new Error('public projects unavailable');
    expect(publicList.data.map((row) => row.title)).toContain('Acceptance retrieval system');

    const publicDetail = await loadProjectDetail('acceptance-retrieval-system');
    expect(publicDetail.status).toBe('ready');
    if (publicDetail.status !== 'ready' || !publicDetail.data) {
      throw new Error('public project detail unavailable');
    }
    expect(publicDetail.data).toMatchObject({
      title: 'Acceptance retrieval system',
      repositoryUrl: 'https://github.com/example/acceptance-retrieval',
    });
    expect(publicDetail.data.research.map((row) => row.title)).toContain(
      'Acceptance retrieval research',
    );
    expect(publicDetail.data.technologies).toContain('Acceptance TypeScript');

    const listHtml = renderToStaticMarkup(await ProjectsPage());
    expect(listHtml).toContain('Acceptance retrieval system');

    const detailHtml = renderToStaticMarkup(
      await ProjectDetailPage({
        params: Promise.resolve({ slug: 'acceptance-retrieval-system' }),
      }),
    );
    expect(detailHtml).toContain('Acceptance retrieval system');
    expect(detailHtml).toContain('https://github.com/example/acceptance-retrieval');
    expect(detailHtml).toContain('Acceptance retrieval research');

    const search = await searchPublicContent(getDefaultPool(), { query: 'Acceptance retrieval' });
    expect(search.map((hit) => hit.title)).toContain('Acceptance retrieval system');

    const searchHtml = renderToStaticMarkup(
      await SearchPage({ searchParams: Promise.resolve({ q: 'Acceptance retrieval' }) }),
    );
    expect(searchHtml).toContain('Acceptance retrieval system');

    await pool.query('insert into person (full_name, contact_email) values ($1, $2)', [
      'Acceptance Owner',
      CONTACT_EMAIL,
    ]);

    const homeHtml = await renderStream(await HomePage());
    expect(homeHtml).toContain('Acceptance Owner');
    expect(homeHtml).toContain('Acceptance retrieval system');

    const aboutHtml = await renderStream(await AboutPage());
    expect(aboutHtml).toContain('About');

    const contactHtml = renderToStaticMarkup(await ContactPage());
    expect(contactHtml).toContain(`mailto:${CONTACT_EMAIL}`);
    expect(contactHtml).toContain('contact-form');

    const submission = await contactRoute(
      contactRequest({
        name: 'Acceptance Visitor',
        email: 'visitor@example.com',
        subject: 'Question about the acceptance project',
        message: 'This message is deliberately longer than twenty characters.',
        startedAt: Date.now() - 5_000,
        sourcePath: '/contact',
      }),
    );
    expect(submission.status).toBe(202);

    const inbox = await adminContactList(readRequest('/api/v1/admin/contact'));
    expect(inbox.status).toBe(200);
    const inboxBody = (await inbox.json()) as {
      data: { total: number; rows: Array<{ id: string; status: string }> };
    };
    expect(inboxBody.data.total).toBe(1);
    const messageId = inboxBody.data.rows[0]!.id;

    for (const status of ['READ', 'RESPONDED', 'ARCHIVED']) {
      const review = await adminContactUpdate(
        jsonRequest(`/api/v1/admin/contact/${messageId}`, 'PATCH', { status }),
        { params: Promise.resolve({ id: messageId }) },
      );
      expect(review.status).toBe(200);
      expect(((await review.json()) as { data: { status: string } }).data.status).toBe(status);
    }

    const audit = await listAuditEntries(pool, { limit: 50 });
    expect(audit.some((entry) => entry.action === 'CONTACT_STATUS_CHANGED')).toBe(true);
    expect(audit.some((entry) => entry.action === 'MEDIA_UPLOADED')).toBe(true);
  });

  it('reads and writes site settings and section switches through the guarded API', async () => {
    await pool.query('insert into site_setting (id) values (true) on conflict (id) do nothing');
    const initial = await settingsGet(
      new NextRequest(`${ORIGIN}/api/v1/admin/settings`, {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      }),
    );
    expect(initial.status).toBe(200);

    const saved = await settingsPut(
      jsonRequest('/api/v1/admin/settings', 'PUT', {
        siteName: 'Acceptance site',
        contactEmail: CONTACT_EMAIL,
        robotsPolicy: 'NOINDEX',
        maintenanceMode: false,
      }),
    );
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as { data: { siteName: string; contactEmail: string } };
    expect(savedBody.data).toMatchObject({
      siteName: 'Acceptance site',
      contactEmail: CONTACT_EMAIL,
    });

    const sections = await sectionsGet(readRequest('/api/v1/admin/sections'));
    expect(sections.status).toBe(200);
    const sectionRows = (await sections.json()) as {
      data: Array<{ section: string; isEnabled: boolean }>;
    };
    const projects = sectionRows.data.find((row) => row.section === 'PROJECTS');
    expect(projects?.isEnabled).toBe(true);

    const switched = await sectionsPut(
      jsonRequest('/api/v1/admin/sections', 'PUT', {
        sections: sectionRows.data.map((row) => ({
          ...row,
          isEnabled: row.section === 'PROJECTS' ? false : row.isEnabled,
        })),
      }),
    );
    expect(switched.status).toBe(200);
    const switchedRows = (await switched.json()) as {
      data: Array<{ section: string; isEnabled: boolean }>;
    };
    expect(switchedRows.data.find((row) => row.section === 'PROJECTS')?.isEnabled).toBe(false);
  });

  it('publishes an article with a real cover, SEO record and public reading page', async () => {
    const cover = await upload(
      new File([PNG], 'article-cover.png', { type: 'image/png' }),
      'IMAGE',
    );

    const article = await createContent('article', {
      title: 'Acceptance article draft',
      slug: 'acceptance-article-draft',
      excerpt: 'An excerpt entered through the CMS.',
      contentMd: '## Acceptance article\n\nThe body is stored as Markdown.',
      coverMediaId: cover.id,
      visibility: 'PUBLIC',
      readingMinutes: 2,
    });
    const articleId = String(article.id);
    expect(article.publishState).toBe('DRAFT');

    const edited = await updateContent('article', articleId, {
      title: 'Acceptance article',
      contentMd: '## Acceptance article\n\nThe edited body is stored as Markdown.',
    });
    expect(edited.title).toBe('Acceptance article');

    const seo = await createContent('seo_record', {
      path: '/writing/acceptance-article-draft',
      title: 'Acceptance article SEO title',
      description: 'Acceptance article SEO description.',
      robotsPolicy: 'INDEX',
    });
    expect(seo.path).toBe('/writing/acceptance-article-draft');

    const published = await publish('article', articleId);
    expect(published.publishState).toBe('PUBLISHED');

    const articleList = await loadArticles();
    expect(articleList.status).toBe('ready');
    if (articleList.status !== 'ready') throw new Error('public articles unavailable');
    expect(articleList.data.map((row) => row.title)).toContain('Acceptance article');

    const publicArticle = await loadArticle('acceptance-article-draft');
    expect(publicArticle.status).toBe('ready');
    if (publicArticle.status !== 'ready' || !publicArticle.data) {
      throw new Error('public article unavailable');
    }
    expect(publicArticle.data.contentMd).toContain('edited body');
    expect(publicArticle.data.coverMedia?.id).toBe(cover.id);

    const metadata = await pageMetadata({ path: '/writing/acceptance-article-draft' });
    expect(metadata.title).toBe('Acceptance article SEO title');
    expect(metadata.description).toBe('Acceptance article SEO description.');

    const articleHtml = renderToStaticMarkup(
      await ArticlePage({ params: Promise.resolve({ slug: 'acceptance-article-draft' }) }),
    );
    expect(articleHtml).toContain('Acceptance article');
    expect(articleHtml).toContain('/api/v1/media/' + String(cover.id));
    expect(articleHtml).toContain('edited body');

    const media = await mediaRoute(new NextRequest(`${ORIGIN}/api/v1/media/${cover.id}`), {
      params: Promise.resolve({ id: String(cover.id) }),
    });
    expect(media.status).toBe(200);
    expect(media.headers.get('content-type')).toBe('image/png');
    expect(media.headers.get('cache-control')).toContain('public');
    expect((await media.arrayBuffer()).byteLength).toBe(PNG.byteLength);

    const publicDetail = await loadArticle('acceptance-article-draft');
    expect(publicDetail.status).toBe('ready');
  });
});
