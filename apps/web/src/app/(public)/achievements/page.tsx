import { formatPeriod } from '@portfolio/utilities';
import type { Metadata } from 'next';
import { EmptyState, MetaList, PageHeader, Prose } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { loadAchievements } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.achievements,
    description: publicCopy.pageIntro.achievements,
    path: '/achievements',
  });
}

export default async function AchievementsPage() {
  await requireSection('ACHIEVEMENTS');
  const result = await loadAchievements();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader
        title={publicCopy.sections.achievements}
        intro={publicCopy.pageIntro.achievements}
      />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.achievements.heading}
          body={publicCopy.empty.achievements.body}
          level={2}
        />
      ) : (
        <ol className="entry-list">
          {result.data.map((achievement) => (
            <li key={achievement.id}>
              <article className="entry" aria-labelledby={`achievement-${achievement.id}`}>
                <header className="entry__head">
                  <h3 id={`achievement-${achievement.id}`} className="entry__title">
                    {achievement.title}
                  </h3>
                  {achievement.organization ? (
                    <p className="entry__org">{achievement.organization.name}</p>
                  ) : null}
                  {formatPeriod(achievement) ? (
                    <p className="entry__period">{formatPeriod(achievement)}</p>
                  ) : null}
                </header>

                <MetaList
                  items={[
                    {
                      term: publicCopy.labels.kind,
                      value: valueLabels.achievementKind[achievement.kind],
                    },
                    { term: publicCopy.labels.location, value: achievement.locationText },
                  ]}
                />

                <Prose markdown={achievement.description} />

                {achievement.evidenceUrl ? (
                  <p className="entry__links">
                    <a href={achievement.evidenceUrl} rel="noopener noreferrer" target="_blank">
                      {publicCopy.labels.evidence}
                    </a>
                  </p>
                ) : null}
              </article>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
