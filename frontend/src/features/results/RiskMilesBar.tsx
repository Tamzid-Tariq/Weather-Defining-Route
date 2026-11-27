import { useId, useState } from 'react';
import type { PreviewRoute, RiskLevel } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';

export default function RiskMilesBar({
  summary,
  distanceMiles,
}: {
  summary: NonNullable<PreviewRoute['summary']>;
  distanceMiles: number;
}) {
  const id = useId();
  const [hovered, setHovered] = useState<RiskLevel | null>(null);
  const [focused, setFocused] = useState<RiskLevel | null>(null);
  const active = focused ?? hovered;
  const label = (level: RiskLevel) =>
    `${riskMetadata[level].label}: ${summary.risk_miles[level].toFixed(2)} miles`;
  return (
    <div className="relative mt-3">
      <div
        className="flex h-11 items-center rounded-lg focus-within:ring-2 focus-within:ring-slate-600"
        role="group"
        aria-label="Risk distances in miles"
      >
        {(Object.keys(riskMetadata) as RiskLevel[]).map((level) => (
          <button
            key={level}
            type="button"
            className="flex h-11 min-w-0 items-center focus:outline-none"
            style={{ width: `${(summary.risk_miles[level] / distanceMiles) * 100}%` }}
            aria-label={label(level)}
            aria-describedby={active === level ? id : undefined}
            onMouseEnter={() => setHovered(level)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setFocused(level)}
            onBlur={() => setFocused(null)}
            onClick={() => setFocused(level)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                if (active) event.stopPropagation();
                setFocused(null);
                setHovered(null);
              }
            }}
          >
            <span
              className="block h-3 w-full"
              style={{ backgroundColor: riskMetadata[level].color }}
            />
          </button>
        ))}
      </div>
      {active && (
        <span
          id={id}
          role="tooltip"
          onMouseEnter={() => setHovered(active)}
          onMouseLeave={() => setHovered(null)}
          className="absolute bottom-full left-0 z-10 rounded-md bg-slate-900 px-3 py-2 text-xs text-white"
        >
          {label(active)}
        </span>
      )}
    </div>
  );
}
