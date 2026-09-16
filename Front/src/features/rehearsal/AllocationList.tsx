import { assetGroupNames } from './issueLabels';
import { assetGroups } from './allocation';
import type { AssetGroup } from './types';

export default function AllocationList({
  ratios,
}: {
  ratios: Array<{ type: AssetGroup; ratio: number }>;
}) {
  return (
    <ul className="space-y-3">
      {assetGroups.map(({ type, color }) => {
        const ratio = ratios.find((item) => item.type === type)?.ratio ?? 0;
        return (
          <li key={type}>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-body text-text-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                {assetGroupNames[type]}
              </span>
              <strong className="text-body text-text-1">
                {(ratio * 100).toFixed(1)}%
              </strong>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(0, Math.min(100, ratio * 100))}%`,
                  background: color,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
