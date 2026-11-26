import { expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import { buildRouteLayers, localStyle, riskZoneLayers } from './layers';

it('preserves exact server zone geometry, identities and categories for every route', () => {
  const routes = parsePreview(fixture).routes;
  routes[0].zones![0].risk_level = 'severe';
  routes[0].zones![1].risk_level = 'no_travel';
  const features = buildRouteLayers(routes, routes[0].id).zones.features;
  const expected = routes.flatMap((route) => route.zones!);
  expect(features.map((feature) => feature.geometry)).toEqual(
    expected.map((zone) => zone.geometry),
  );
  expect(features.map((feature) => feature.properties?.risk_level)).toEqual(
    expected.map((zone) => zone.risk_level),
  );
  expect(new Set(features.map((feature) => feature.id)).size).toBe(features.length);
  expect(features.filter((feature) => feature.properties?.selected)).toHaveLength(
    routes[0].zones!.length,
  );
});

it('uses valid native solid/thicker/white-dash/Unknown treatments', () => {
  const style = {
    ...localStyle,
    sources: {
      'trip-zones': {
        type: 'geojson' as const,
        data: { type: 'FeatureCollection' as const, features: [] },
      },
    },
    layers: [...localStyle.layers, ...riskZoneLayers],
  };
  expect(validateStyleMin(style)).toEqual([]);
  const base = riskZoneLayers.find((layer) => layer.id === 'risk-zones')!;
  expect(base.paint!['line-width']).toEqual([
    'match',
    ['get', 'risk_level'],
    ['severe', 'no_travel'],
    5,
    3,
  ]);
  const noTravel = riskZoneLayers.find((layer) => layer.id === 'no-travel-center')!;
  expect(noTravel.filter).toContainEqual(['==', ['get', 'risk_level'], 'no_travel']);
  expect(noTravel.paint).toMatchObject({
    'line-color': '#ffffff',
    'line-width': 1,
    'line-dasharray': [2, 2],
  });
  const unknown = riskZoneLayers.find((layer) => layer.id === 'unknown-zones')!;
  expect(unknown.paint!['line-dasharray']).toEqual([2, 2]);
});
