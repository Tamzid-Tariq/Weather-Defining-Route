import type { FeatureCollection, Polygon } from 'geojson';
import type { Heatmap, RiskLevel } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';

export function createForecastStore() {
  let hour = 0;
  let changedAt: number | null = null;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => hour,
    getChangedAt: () => changedAt,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setHour: (value: number) => {
      const next = Math.max(0, Math.min(48, Math.round(value)));
      if (!Number.isFinite(value) || next === hour) return;
      hour = next;
      changedAt = performance.now();
      listeners.forEach((listener) => listener());
    },
  };
}
export type ForecastStore = ReturnType<typeof createForecastStore>;

export function buildHeatmapFeatures(heatmap: Heatmap): FeatureCollection<Polygon> {
  return {
    type: 'FeatureCollection',
    features: heatmap.cells.map((cell) => ({
      type: 'Feature',
      id: cell.id,
      geometry: cell.geometry,
      properties: { cell_id: cell.id },
    })),
  };
}

interface StateTarget {
  setFeatureState(
    target: { source: string; id: string },
    state: { color: string; unknown: boolean; level: RiskLevel },
  ): unknown;
}

export function bindForecast(
  target: StateTarget,
  heatmap: Heatmap,
  store: ForecastStore,
  onApplied: (hour: number, elapsedMs: number | null) => void,
  schedule = requestAnimationFrame,
  cancel = cancelAnimationFrame,
): () => void {
  let pending: number | null = null;
  const update = () => {
    if (pending !== null) return;
    pending = schedule(() => {
      pending = null;
      const hour = store.getSnapshot();
      heatmap.cells.forEach((cell, index) => {
        const level = heatmap.risk_grid[hour][index];
        target.setFeatureState(
          { source: 'forecast-areas', id: cell.id },
          { color: riskMetadata[level].color, unknown: level === 'unknown', level },
        );
      });
      const changedAt = store.getChangedAt();
      onApplied(hour, changedAt === null ? null : performance.now() - changedAt);
    });
  };
  const unsubscribe = store.subscribe(update);
  update();
  return () => {
    unsubscribe();
    if (pending !== null) cancel(pending);
  };
}
