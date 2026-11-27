import { useState } from 'react';
import type { RoutePreview } from '../../api/preview';

const copy: Record<string, string> = {
  NO_ROUTES: 'No routes were returned for this trip.',
  WEATHER_PARTIAL:
    'Some checkpoint or corridor weather is missing. Unknown areas are shown as No data; incomplete ETA weather prevents recommendation for affected routes.',
  WEATHER_UNAVAILABLE:
    'Weather could not be loaded for the affected analysis data. See the recommendation status and No data indicators.',
  WEATHER_QUOTA_EXHAUSTED:
    'The free weather quota is used up for now. Try again later.',
  GEOMETRY_DISTANCE_MISMATCH:
    'Distances or arrival times are approximate for this route.',
  ETA_APPROXIMATED: 'Distances or arrival times are approximate for this route.',
};

export default function RouteWarnings({ preview }: { preview: RoutePreview }) {
  const [dismissed, setDismissed] = useState({ preview, keys: [] as string[] });
  const hidden = dismissed.preview === preview ? dismissed.keys : [];
  const warnings = [
    ...preview.warnings.map((code) => ({ code, route: '' })),
    ...preview.routes.flatMap((route) =>
      route.warnings.map((code) => ({
        code,
        route: `Route ${String.fromCharCode(65 + route.provider_index)}: `,
      })),
    ),
  ].filter(
    (item, index, items) =>
      items.findIndex(
        (other) => other.code === item.code && other.route === item.route,
      ) === index,
  );
  const visible = warnings.filter((item) => !hidden.includes(item.route + item.code));
  if (!visible.length) return null;
  return (
    <section aria-label="Analysis warnings" className="mt-3 space-y-2">
      {visible.map(({ code, route }) => {
        const text =
          code === 'FEWER_ROUTES_THAN_REQUESTED'
            ? `Only ${preview.routes.length} route(s) available for this trip.`
            : (copy[code] ?? 'Some analysis data is unavailable.');
        return (
          <div
            key={route + code}
            role="status"
            className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-950"
          >
            <p className="min-w-0 flex-1">
              {route}
              {text}
            </p>
            <button
              type="button"
              aria-label={`Dismiss warning: ${route}${code}`}
              className="min-h-11 min-w-11 shrink-0 rounded-lg border border-slate-800 px-2 text-xs focus-visible:ring-2 focus-visible:ring-slate-900"
              onClick={() => setDismissed({ preview, keys: [...hidden, route + code] })}
            >
              Dismiss
            </button>
          </div>
        );
      })}
    </section>
  );
}
