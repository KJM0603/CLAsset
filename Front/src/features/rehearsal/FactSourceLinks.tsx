import { sourceLinkLabel } from './issueLabels';
import type { FactSourceLink } from './types';

interface FactSourceLinksProps {
  factIndex: number;
  factSourceLinks: FactSourceLink[];
}

/** Links only the sources that the imported handoff bundle connected to this fact. */
export default function FactSourceLinks({
  factIndex,
  factSourceLinks,
}: FactSourceLinksProps) {
  const sources =
    factSourceLinks.find((item) => item.factIndex === factIndex)?.sources ?? [];
  if (sources.length === 0) return null;

  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 pl-3 text-caption">
      {sources.map((source) => (
        <a
          key={`${source.url}-${source.publishedAt}`}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline-offset-2 hover:underline"
          aria-label={`${sourceLinkLabel(source.sourceType)}: ${source.publisher} ${source.title}`}
        >
          {sourceLinkLabel(source.sourceType)} ↗
        </a>
      ))}
    </div>
  );
}
