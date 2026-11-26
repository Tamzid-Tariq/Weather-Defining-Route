import type { FeatureCollection, LineString } from 'geojson';
import type { PreviewRoute } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';

export const routeColors = ['#2563EB', '#7C3AED', '#475569'];
export const localStyle = {
  version: 8 as const,
  name: 'Local route geometry; no basemap tiles',
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background' as const,
      paint: { 'background-color': '#eef3f7' },
    },
  ],
};

export function buildRouteLayers(
  routes: PreviewRoute[],
  selectedId: string,
): { routes: FeatureCollection<LineString>; zones: FeatureCollection<LineString> } {
  return {
    routes: {
      type: 'FeatureCollection',
      features: routes.map((route) => ({
        type: 'Feature',
        id: route.id,
        geometry: route.geometry,
        properties: {
          route_id: route.id,
          selected: route.id === selectedId,
          color: routeColors[route.provider_index % routeColors.length],
        },
      })),
    },
    zones: {
      type: 'FeatureCollection',
      features: routes.flatMap((route) =>
        (route.zones ?? [])
          .filter((zone) => zone.risk_level !== undefined)
          .map((zone) => ({
            type: 'Feature' as const,
            id: `${route.id}-zone-${zone.checkpoint_index}`,
            geometry: zone.geometry,
            properties: {
              route_id: route.id,
              selected: route.id === selectedId,
              color: riskMetadata[zone.risk_level ?? 'unknown'].color,
              unknown: zone.risk_level === 'unknown',
            },
          })),
      ),
    },
  };
}
