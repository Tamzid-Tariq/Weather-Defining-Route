import type { FeatureCollection, LineString } from 'geojson';
import type { LineLayerSpecification } from 'maplibre-gl';
import type { PreviewRoute } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';

import { routeColors } from '../../domain/routeIdentity';
export { routeColors } from '../../domain/routeIdentity';
export const riskZoneLayers: LineLayerSpecification[] = [
  {
    id: 'risk-zones',
    type: 'line',
    source: 'trip-zones',
    filter: [
      'all',
      ['==', ['get', 'selected'], true],
      ['==', ['get', 'unknown'], false],
    ],
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['match', ['get', 'risk_level'], ['severe', 'no_travel'], 5, 3],
    },
  },
  {
    id: 'no-travel-center',
    type: 'line',
    source: 'trip-zones',
    filter: [
      'all',
      ['==', ['get', 'selected'], true],
      ['==', ['get', 'risk_level'], 'no_travel'],
    ],
    paint: { 'line-color': '#ffffff', 'line-width': 1, 'line-dasharray': [2, 2] },
  },
  {
    id: 'unknown-zones',
    type: 'line',
    source: 'trip-zones',
    filter: [
      'all',
      ['==', ['get', 'selected'], true],
      ['==', ['get', 'unknown'], true],
    ],
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 3,
      'line-dasharray': [2, 2],
    },
  },
];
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
              risk_level: zone.risk_level,
            },
          })),
      ),
    },
  };
}
