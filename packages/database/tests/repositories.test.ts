import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  getCanonicalIdentity,
  getPublicProjectBySlug,
  listPublicAchievements,
  listPublicEducation,
  listPublicExperience,
  listPublicProjects,
  listPublicPublications,
  listPublicResearchProjects,
  listPublicRoles,
  listPublicSkills,
  listPublicTimeline,
  listPublishedArticles,
} from '../src/repositories';
import { fixtures, insertRow, testPool, truncateAll } from './helpers';

let pool: Pool;

beforeAll(() => {
  pool = testPool();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
});

describe('canonical identity repository (§8)', () => {
  it('returns null while the owner has not been entered', async () => {
    expect(await getCanonicalIdentity(pool)).toBeNull();
  });

  it('assembles the identity from its canonical tables and hides private profiles', async () => {
    const personId = await insertRow(
      pool,
      'person',
      fixtures.person({
        full_name: 'Test Owner',
        display_name: 'Test',
        professional_title: 'Researcher',
        short_intro: 'Short introduction',
      }),
    );

    await insertRow(pool, 'person_biography', {
      person_id: personId,
      kind: 'SHORT',
      content_md: 'Short biography text',
      version: 1,
      is_current: true,
    });
    await insertRow(pool, 'person_biography', {
      person_id: personId,
      kind: 'SHORT',
      content_md: 'Old short biography',
      version: 2,
      is_current: false,
    });
    await insertRow(pool, 'person_biography', {
      person_id: personId,
      kind: 'LONG',
      content_md: 'Long biography text',
      version: 1,
      is_current: true,
    });

    await insertRow(pool, 'person_language', {
      person_id: personId,
      language_code: 'ar',
      label: 'Arabic',
      proficiency: 'NATIVE',
      display_order: 1,
    });
    await insertRow(pool, 'person_language', {
      person_id: personId,
      language_code: 'en',
      label: 'English',
      proficiency: 'FLUENT',
      display_order: 2,
    });

    await insertRow(pool, 'external_profile', {
      person_id: personId,
      kind: 'GITHUB',
      url: 'https://github.com/example',
      display_order: 2,
    });
    await insertRow(pool, 'external_profile', {
      person_id: personId,
      kind: 'ORCID',
      url: 'https://orcid.org/0000-0000-0000-0000',
      display_order: 1,
      is_primary: true,
    });
    await insertRow(pool, 'external_profile', {
      person_id: personId,
      kind: 'LINKEDIN',
      url: 'https://www.linkedin.com/in/example',
      visibility: 'PRIVATE',
    });

    const identity = await getCanonicalIdentity(pool);

    expect(identity).not.toBeNull();
    expect(identity?.person.fullName).toBe('Test Owner');
    expect(identity?.person.displayName).toBe('Test');
    expect(identity?.shortBiography).toBe('Short biography text');
    expect(identity?.longBiography).toBe('Long biography text');
    expect(identity?.languages.map((language) => language.languageCode)).toEqual(['ar', 'en']);
    expect(identity?.externalProfiles.map((profile) => profile.kind)).toEqual(['ORCID', 'GITHUB']);
  });

  it('only exposes a public profile image', async () => {
    const publicMediaId = await insertRow(pool, 'media_asset', fixtures.mediaAsset());
    const privateMediaId = await insertRow(
      pool,
      'media_asset',
      fixtures.mediaAsset({ visibility: 'PRIVATE' }),
    );

    const publicPerson = await insertRow(
      pool,
      'person',
      fixtures.person({ profile_media_id: publicMediaId }),
    );
    expect((await getCanonicalIdentity(pool))?.person.profileMedia?.id).toBe(publicMediaId);

    await pool.query('update person set profile_media_id = $1 where id = $2', [
      privateMediaId,
      publicPerson,
    ]);
    expect((await getCanonicalIdentity(pool))?.person.profileMedia).toBeNull();
  });
});

describe('public content repositories (§17, §52)', () => {
  it('lists only public, live education records, featured first', async () => {
    const institutionId = await insertRow(pool, 'organization', fixtures.organization());

    await insertRow(
      pool,
      'education',
      fixtures.education(institutionId, { degree_name: 'Public older' }),
    );
    await insertRow(
      pool,
      'education',
      fixtures.education(institutionId, { degree_name: 'Public featured', is_featured: true }),
    );
    await insertRow(
      pool,
      'education',
      fixtures.education(institutionId, { degree_name: 'Private', visibility: 'PRIVATE' }),
    );
    await insertRow(
      pool,
      'education',
      fixtures.education(institutionId, { degree_name: 'Deleted', deleted_at: new Date() }),
    );

    const education = await listPublicEducation(pool);

    expect(education.map((entry) => entry.degreeName)).toEqual(['Public featured', 'Public older']);
  });

  it('lists only public experience records', async () => {
    const organizationId = await insertRow(
      pool,
      'organization',
      fixtures.organization({ kind: 'EMPLOYER' }),
    );

    await insertRow(
      pool,
      'experience',
      fixtures.experience(organizationId, { role_title: 'Public role' }),
    );
    await insertRow(
      pool,
      'experience',
      fixtures.experience(organizationId, { role_title: 'Admin role', visibility: 'ADMIN_ONLY' }),
    );

    const experience = await listPublicExperience(pool);

    expect(experience.map((entry) => entry.roleTitle)).toEqual(['Public role']);
  });

  it('lists public roles with their home organization and hides the rest', async () => {
    const employerId = await insertRow(
      pool,
      'organization',
      fixtures.organization({ kind: 'EMPLOYER', name: 'Public Employer' }),
    );

    await insertRow(
      pool,
      'role',
      fixtures.role({ title: 'Public role', organization_id: employerId, display_order: 2 }),
    );
    await insertRow(pool, 'role', fixtures.role({ title: 'First role', display_order: 1 }));
    await insertRow(pool, 'role', fixtures.role({ title: 'Private role', visibility: 'PRIVATE' }));

    const roles = await listPublicRoles(pool);

    expect(roles.map((entry) => entry.title)).toEqual(['First role', 'Public role']);
    expect(roles[1]?.organization?.name).toBe('Public Employer');
    expect(roles[0]?.organization).toBeNull();
  });

  it('shows the registered role title on the stint that fills it', async () => {
    const employerId = await insertRow(
      pool,
      'organization',
      fixtures.organization({ kind: 'EMPLOYER' }),
    );
    const roleId = await insertRow(pool, 'role', fixtures.role({ title: 'Registered title' }));

    await insertRow(
      pool,
      'experience',
      fixtures.experience(employerId, { role_title: null, role_id: roleId, display_order: 10 }),
    );
    await insertRow(
      pool,
      'experience',
      fixtures.experience(employerId, { role_title: 'Free text title', display_order: 0 }),
    );

    const stints = await listPublicExperience(pool);

    expect(stints.map((entry) => entry.roleTitle)).toEqual(['Free text title', 'Registered title']);
    expect(stints[1]?.role).toEqual({ id: roleId, title: 'Registered title' });
    expect(stints[0]?.role).toBeNull();
  });

  it('resolves project technologies through public skills only', async () => {
    const projectId = await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'technology-project' }),
    );
    const publicSkillId = await insertRow(pool, 'skill', fixtures.skill({ name: 'TypeScript' }));
    const privateSkillId = await insertRow(
      pool,
      'skill',
      fixtures.skill({ name: 'Secret Skill', visibility: 'PRIVATE' }),
    );

    await insertRow(pool, 'project_skill', { project_id: projectId, skill_id: publicSkillId });
    await insertRow(pool, 'project_skill', { project_id: projectId, skill_id: privateSkillId });

    const projects = await listPublicProjects(pool);

    expect(projects).toHaveLength(1);
    expect(projects[0]?.technologies).toEqual(['TypeScript']);
  });

  it('returns project detail with public research and publications only', async () => {
    const projectId = await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'detail-project' }),
    );
    const publicResearchId = await insertRow(pool, 'research_project', fixtures.researchProject());
    const privateResearchId = await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ visibility: 'PRIVATE' }),
    );
    const publicPublicationId = await insertRow(pool, 'publication', fixtures.publication());

    await insertRow(pool, 'project_research', {
      project_id: projectId,
      research_project_id: publicResearchId,
    });
    await insertRow(pool, 'project_research', {
      project_id: projectId,
      research_project_id: privateResearchId,
    });
    await insertRow(pool, 'project_publication', {
      project_id: projectId,
      publication_id: publicPublicationId,
    });

    const project = await getPublicProjectBySlug(pool, 'detail-project');

    expect(project).not.toBeNull();
    expect(project?.research.map((entry) => entry.id)).toEqual([publicResearchId]);
    expect(project?.publications.map((entry) => entry.id)).toEqual([publicPublicationId]);
  });

  it('does not expose a private project by slug', async () => {
    await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'hidden-project', visibility: 'PRIVATE' }),
    );

    expect(await getPublicProjectBySlug(pool, 'hidden-project')).toBeNull();
  });

  it('includes public research areas and hides private ones', async () => {
    const publicAreaId = await insertRow(pool, 'research_area', {
      name: 'Machine Learning',
      slug: 'machine-learning',
    });
    const privateAreaId = await insertRow(pool, 'research_area', {
      name: 'Hidden Area',
      slug: 'hidden-area',
      visibility: 'PRIVATE',
    });
    const researchId = await insertRow(pool, 'research_project', fixtures.researchProject());

    await insertRow(pool, 'research_project_area', {
      research_project_id: researchId,
      research_area_id: publicAreaId,
    });
    await insertRow(pool, 'research_project_area', {
      research_project_id: researchId,
      research_area_id: privateAreaId,
    });

    const research = await listPublicResearchProjects(pool);

    expect(research[0]?.researchAreas.map((area) => area.name)).toEqual(['Machine Learning']);
  });

  it('publishes only articles that are PUBLISHED, public and already due', async () => {
    await insertRow(pool, 'article', fixtures.article({ title: 'Draft', slug: 'draft-article' }));
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Scheduled future',
        slug: 'scheduled-future',
        publish_state: 'SCHEDULED',
        visibility: 'PUBLIC',
        scheduled_for: new Date(Date.now() + 86_400_000),
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Published future',
        slug: 'published-future',
        publish_state: 'PUBLISHED',
        visibility: 'PUBLIC',
        published_at: new Date(Date.now() + 86_400_000),
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Published private',
        slug: 'published-private',
        publish_state: 'PUBLISHED',
        visibility: 'PRIVATE',
        published_at: new Date(Date.now() - 86_400_000),
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Published live',
        slug: 'published-live',
        publish_state: 'PUBLISHED',
        visibility: 'PUBLIC',
        published_at: new Date(Date.now() - 86_400_000),
      }),
    );

    const articles = await listPublishedArticles(pool);

    expect(articles.map((article) => article.title)).toEqual(['Published live']);
  });

  it('shows a scheduled article from its scheduled moment, never before (§13)', async () => {
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Due now',
        slug: 'due-now',
        publish_state: 'SCHEDULED',
        visibility: 'PUBLIC',
        scheduled_for: new Date(Date.now() - 60_000),
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Later today',
        slug: 'later-today',
        publish_state: 'SCHEDULED',
        visibility: 'PUBLIC',
        scheduled_for: new Date(Date.now() + 86_400_000),
      }),
    );

    const articles = await listPublishedArticles(pool);

    expect(articles.map((article) => article.title)).toEqual(['Due now']);
  });

  it('filters publications, skills, achievements and timeline entries by visibility', async () => {
    await insertRow(pool, 'publication', fixtures.publication({ title: 'Public paper' }));
    await insertRow(
      pool,
      'publication',
      fixtures.publication({ title: 'Private paper', visibility: 'PRIVATE' }),
    );
    await insertRow(pool, 'skill', fixtures.skill({ name: 'Public skill' }));
    await insertRow(
      pool,
      'skill',
      fixtures.skill({ name: 'Admin skill', visibility: 'ADMIN_ONLY' }),
    );
    await insertRow(pool, 'achievement', fixtures.achievement({ title: 'Public award' }));
    await insertRow(
      pool,
      'achievement',
      fixtures.achievement({ title: 'Private award', visibility: 'PRIVATE' }),
    );
    await insertRow(pool, 'timeline_entry', {
      title: 'Public milestone',
      start_date: '2022-01-01',
      visibility: 'PUBLIC',
      publish_state: 'PUBLISHED',
      published_at: new Date('2024-01-01T00:00:00Z'),
    });
    await insertRow(pool, 'timeline_entry', {
      title: 'Private milestone',
      start_date: '2022-02-01',
      visibility: 'PRIVATE',
    });

    expect((await listPublicPublications(pool)).map((entry) => entry.title)).toEqual([
      'Public paper',
    ]);
    expect((await listPublicSkills(pool)).map((entry) => entry.name)).toEqual(['Public skill']);
    expect((await listPublicAchievements(pool)).map((entry) => entry.title)).toEqual([
      'Public award',
    ]);
    expect((await listPublicTimeline(pool)).map((entry) => entry.title)).toEqual([
      'Public milestone',
    ]);
  });

  it('honours the featured filter', async () => {
    await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'featured-project', is_featured: true }),
    );
    await insertRow(pool, 'project', fixtures.project({ slug: 'ordinary-project' }));

    const featured = await listPublicProjects(pool, { featuredOnly: true });

    expect(featured.map((project) => project.slug)).toEqual(['featured-project']);
  });
});
