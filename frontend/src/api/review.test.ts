import { describe, expect, it } from 'vitest';
import fixture from '../../../contracts/route-analysis.json';
import preview from '../../../contracts/route-preview.json';
import { parseAnalysis } from './analysis';
import { parsePreview, readApiBody } from './preview';

describe('strict response types', () => {
  it('accepts the conforming complete fixture', () =>
    expect(parseAnalysis(fixture).routes).toHaveLength(3));
  it.each([
    [
      'interval string',
      (v: typeof fixture) =>
        Object.assign(v.request, { checkpoint_interval_miles: '25' }),
    ],
    [
      'fractional duration',
      (v: typeof fixture) => {
        v.routes[0].duration_seconds = 1.25;
      },
    ],
    [
      'negative provider index',
      (v: typeof fixture) => {
        v.routes[0].provider_index = -1;
      },
    ],
    [
      'array risk enum',
      (v: typeof fixture) =>
        Object.assign(v.routes[0].checkpoints[0].risk, { level: ['low'] }),
    ],
    [
      'array grid enum',
      (v: typeof fixture) => Object.assign(v.heatmap.risk_grid[0], { 0: ['low'] }),
    ],
    [
      'array warning enum',
      (v: typeof fixture) => {
        v.warnings = [
          { code: ['WEATHER_PARTIAL'], message: 'partial', route_id: null },
        ] as never;
      },
    ],
    [
      'array missing reason',
      (v: typeof fixture) =>
        Object.assign(v.routes[0].checkpoints[0].missing_reasons, {
          rain: ['NOT_RETURNED'],
        }),
    ],
    [
      'negative cargo',
      (v: typeof fixture) => {
        v.request.load_weight_lb = -1;
      },
    ],
    [
      'oversized cargo',
      (v: typeof fixture) => {
        v.request.load_weight_lb = 100001;
      },
    ],
    [
      'duplicate provider index',
      (v: typeof fixture) => {
        v.routes[1].provider_index = v.routes[0].provider_index;
      },
    ],
  ])('rejects %s without coercion', (_name, mutate) => {
    const value = structuredClone(fixture);
    mutate(value);
    expect(() => parseAnalysis(value)).toThrow('invalid');
  });
  it.each([-1, 0.25, '0', true])(
    'rejects invalid preview provider index %s',
    (index) => {
      const value = structuredClone(preview);
      Object.assign(value.routes[0], { provider_index: index });
      expect(() => parsePreview(value)).toThrow('invalid');
    },
  );
  it('preserves request ID, retry delay and field details', async () => {
    await expect(
      readApiBody(
        new Response(
          JSON.stringify({
            error: { message: 'Unavailable', fields: { origin: ['Select origin'] } },
            request_id: 'request-123',
          }),
          { status: 429, headers: { 'Retry-After': '12' } },
        ),
      ),
    ).rejects.toMatchObject({
      message: 'Unavailable Try again in 12 seconds.',
      requestId: 'request-123',
      details: { origin: ['Select origin'] },
    });
  });
});
