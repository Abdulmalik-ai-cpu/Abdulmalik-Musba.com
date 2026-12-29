import type { Education, Experience, Skill } from '@portfolio/domain';
import { formatPeriod } from '@portfolio/utilities';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { MetaList, Prose } from './primitives';

/** One employment record (§9 Experience): organisation, role, period, detail and evidence. */
export function ExperienceItem({ entry }: { entry: Experience }) {
  const headingId = `experience-${entry.id}`;

  return (
    <article className="entry" aria-labelledby={headingId}>
      <header className="entry__head">
        <h3 id={headingId} className="entry__title">
          {entry.roleTitle}
        </h3>
        <p className="entry__org">
          {entry.organization.url ? (
            <a href={entry.organization.url} rel="noopener noreferrer" target="_blank">
              {entry.organization.name}
            </a>
          ) : (
            entry.organization.name
          )}
        </p>
        <p className="entry__period">{formatPeriod(entry, { presentLabel: publicCopy.present })}</p>
      </header>

      <MetaList
        items={[
          {
            term: publicCopy.labels.employmentType,
            value: entry.employmentType ? valueLabels.employmentType[entry.employmentType] : null,
          },
          { term: publicCopy.labels.location, value: entry.locationText },
        ]}
      />

      <Prose markdown={entry.description} />
      {entry.achievements ? (
        <>
          <h4 className="entry__subheading">{publicCopy.labels.achievements}</h4>
          <Prose markdown={entry.achievements} />
        </>
      ) : null}

      {entry.evidenceUrl ? (
        <p className="entry__links">
          <a href={entry.evidenceUrl} rel="noopener noreferrer" target="_blank">
            {publicCopy.labels.evidence}
          </a>
        </p>
      ) : null}
    </article>
  );
}

/** One education record (§9 Education): institution, degree, field, period, thesis and result. */
export function EducationItem({ entry }: { entry: Education }) {
  const headingId = `education-${entry.id}`;

  return (
    <article className="entry" aria-labelledby={headingId}>
      <header className="entry__head">
        <h3 id={headingId} className="entry__title">
          {entry.degreeName}
        </h3>
        <p className="entry__org">
          {entry.institution.url ? (
            <a href={entry.institution.url} rel="noopener noreferrer" target="_blank">
              {entry.institution.name}
            </a>
          ) : (
            entry.institution.name
          )}
        </p>
        <p className="entry__period">{formatPeriod(entry, { presentLabel: publicCopy.present })}</p>
      </header>

      <MetaList
        items={[
          { term: publicCopy.labels.field, value: entry.fieldOfStudy },
          {
            term: publicCopy.labels.level,
            value: entry.level ? valueLabels.educationLevel[entry.level] : null,
          },
          { term: publicCopy.labels.grade, value: entry.grade },
          { term: publicCopy.labels.location, value: entry.locationText },
          {
            term: publicCopy.labels.thesis,
            value: entry.thesisUrl ? (
              <a href={entry.thesisUrl} rel="noopener noreferrer" target="_blank">
                {entry.thesisTitle ?? publicCopy.labels.thesis}
              </a>
            ) : (
              entry.thesisTitle
            ),
          },
        ]}
      />

      <Prose markdown={entry.description} />

      {entry.evidenceUrl ? (
        <p className="entry__links">
          <a href={entry.evidenceUrl} rel="noopener noreferrer" target="_blank">
            {publicCopy.labels.evidence}
          </a>
        </p>
      ) : null}
    </article>
  );
}

/**
 * Skills grouped by their category (§9). Proficiency is shown as the stored level, never as an
 * invented percentage.
 */
export function SkillGroup({ category, skills }: { category: string; skills: readonly Skill[] }) {
  if (skills.length === 0) return null;

  const headingId = `skills-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  return (
    <section className="skill-group" aria-labelledby={headingId}>
      <h3 id={headingId} className="skill-group__title">
        {category}
      </h3>
      <ul className="skill-group__list">
        {skills.map((skill) => (
          <li key={skill.id} id={`skill-${skill.id}`} className="skill">
            <span className="skill__name">{skill.name}</span>
            <span className="skill__level">{valueLabels.proficiency[skill.proficiency]}</span>
            {skill.yearsUsed ? (
              <span className="skill__years">
                {publicCopy.labels.yearsUsed}: {skill.yearsUsed}
              </span>
            ) : null}
            {skill.description ? <p className="skill__description">{skill.description}</p> : null}
            {skill.evidenceUrl ? (
              <a href={skill.evidenceUrl} rel="noopener noreferrer" target="_blank">
                {publicCopy.labels.evidence}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
