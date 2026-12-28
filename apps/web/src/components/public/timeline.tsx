import Link from 'next/link';
import { valueLabels } from '@/lib/public-copy';
import { groupTimeline, type TimelineNode } from '@/lib/timeline';

/**
 * The personal timeline (§10). Nodes arrive already merged from the record tables; this
 * component only groups them by year and renders an ordered list, so a screen reader announces
 * the sequence correctly.
 */
export function Timeline({ nodes }: { nodes: readonly TimelineNode[] }) {
  const groups = groupTimeline(nodes);

  if (groups.length === 0) return null;

  return (
    <div className="timeline">
      {groups.map((group) => {
        const headingId = `timeline-${group.year ?? 'undated'}`;

        return (
          <section key={headingId} className="timeline__group" aria-labelledby={headingId}>
            <h3 id={headingId} className="timeline__year">
              {group.year ?? 'Undated'}
            </h3>
            <ol className="timeline__list">
              {group.nodes.map((node) => (
                <li key={node.id} className="timeline__item">
                  <p className="timeline__kind">{valueLabels.timelineKind[node.kind]}</p>
                  <h4 className="timeline__title">
                    {node.href ? <Link href={node.href}>{node.title}</Link> : node.title}
                  </h4>
                  {node.subtitle ? <p className="timeline__subtitle">{node.subtitle}</p> : null}
                  {node.period ? <p className="timeline__period">{node.period}</p> : null}
                  {node.summary ? <p className="timeline__summary">{node.summary}</p> : null}
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
