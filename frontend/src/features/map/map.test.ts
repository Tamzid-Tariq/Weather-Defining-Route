import { describe, expect, it } from 'vitest';
import fixture from '../../../../contracts/route-preview.json';
import { buildRouteLayers, localStyle } from './layers';
import { parsePreview } from '../../api/preview';

describe('route map features', () => {
  it('keeps all alternatives with immutable identities and one selection', () => {
    const routes = parsePreview(fixture).routes;
    const result = buildRouteLayers(routes, routes[1].id);
    expect(result.routes.features).toHaveLength(3);
    expect(result.routes.features.map((feature) => feature.id)).toEqual(
      routes.map((route) => route.id),
    );
    expect(
      result.routes.features.filter((feature) => feature.properties?.selected),
    ).toHaveLength(1);
    expect(result.routes.features[1].geometry).toEqual(routes[1].geometry);
    expect(result.zones.features).toHaveLength(0);
    expect(localStyle.sources).toEqual({});
  });

  it('uses server-clipped zones and distinguishes Unknown without inventing geometry', () => {
    const routes = parsePreview(structuredClone(fixture)).routes;
    routes[0].zones!.forEach((zone) => {
      zone.risk_level = 'unknown';
    });
    const result = buildRouteLayers(routes, routes[0].id);
    expect(result.zones.features).toHaveLength(routes[0].zones!.length);
    expect(result.zones.features[0].geometry).toEqual(routes[0].zones![0].geometry);
    expect(result.zones.features[0].properties?.unknown).toBe(true);
    expect(result.zones.features[0].properties?.color).toBe('#9CA3AF');
  });
});
