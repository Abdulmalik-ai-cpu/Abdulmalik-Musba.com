import type { Metadata } from 'next';
import { PageHeader, EmptyState } from '@/components/public/primitives';
import { SkillGroup } from '@/components/public/records';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadSkills } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.skills,
    description: publicCopy.pageIntro.skills,
    path: '/skills',
  });
}

export default async function SkillsPage() {
  await requireSection('SKILLS');
  const result = await loadSkills();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  const groups = new Map<string, typeof result.data>();
  for (const skill of result.data) {
    const key = skill.category?.name ?? publicCopy.labels.otherCategory;
    groups.set(key, [...(groups.get(key) ?? []), skill]);
  }

  return (
    <>
      <PageHeader title={publicCopy.sections.skills} intro={publicCopy.pageIntro.skills} />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.skills.heading}
          body={publicCopy.empty.skills.body}
          level={2}
        />
      ) : (
        <div className="skill-groups">
          {[...groups.entries()].map(([category, skills]) => (
            <SkillGroup key={category} category={category} skills={skills} />
          ))}
        </div>
      )}
    </>
  );
}
