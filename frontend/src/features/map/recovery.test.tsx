import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-analysis.json';
import { parseAnalysis } from '../../api/analysis';
import { createForecastStore } from '../heatmap/forecast';

const mock = vi.hoisted(() => ({
  fail: false,
  instances: [] as { emit: (event: string) => void; remove: () => void }[],
}));
vi.mock('maplibre-gl', () => {
  class Map {
    events = new globalThis.Map<string, (() => void)[]>();
    canvas = document.createElement('canvas');
    remove = vi.fn();
    constructor() {
      if (mock.fail) throw new Error('Synthetic construction failure');
      mock.instances.push(this);
    }
    on(event: string, callback: (() => void) | string, handler?: () => void) {
      const handlers = this.events.get(event) ?? [];
      handlers.push(typeof callback === 'string' ? handler! : callback);
      this.events.set(event, handlers);
    }
    emit(event: string) {
      this.events.get(event)?.forEach((cb) => cb());
    }
    addControl() {}
    addSource() {}
    addLayer() {}
    addImage() {}
    stop() {}
    resize() {}
    fitBounds() {}
    setLayoutProperty() {}
    setFeatureState() {}
    getCanvas() {
      return this.canvas;
    }
    getSource() {
      return { setData: vi.fn() };
    }
    getLayer() {
      return true;
    }
    queryRenderedFeatures() {
      return [];
    }
    getFeatureState() {
      return { level: 'unknown' };
    }
  }
  class LngLatBounds {
    extend() {
      return this;
    }
    isEmpty() {
      return false;
    }
  }
  return {
    Map,
    LngLatBounds,
    NavigationControl: class {},
    AttributionControl: class {},
    setWorkerUrl: vi.fn(),
  };
});
import RouteMap from './RouteMap';
const data = parseAnalysis(fixture);
function mount() {
  return render(
    <RouteMap
      routes={data.routes}
      selectedId={data.routes[0].id}
      liveBasemap={false}
      onSelect={vi.fn()}
      heatmap={data.heatmap}
      forecastStore={createForecastStore()}
    />,
  );
}
beforeEach(() => {
  mock.fail = false;
  mock.instances = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('keeps forecast controls usable after construction failure, and retry can load a fresh map', () => {
  mock.fail = true;
  mount();
  expect(screen.getByRole('slider')).toBeDefined();
  fireEvent.change(screen.getByRole('slider'), { target: { value: '48' } });
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain('+48');
  mock.fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry map' }));
  act(() => mock.instances[0].emit('load'));
  expect(screen.queryByRole('button', { name: 'Retry map' })).toBeNull();
});
it('times out initialization and disposes the old instance on retry/unmount', () => {
  vi.useFakeTimers();
  const view = mount();
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.getByRole('button', { name: 'Retry map' })).toBeDefined();
  expect(screen.getByRole('slider')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Retry map' }));
  expect(mock.instances[0].remove).toHaveBeenCalledOnce();
  view.unmount();
  expect(mock.instances[1].remove).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it('clears a transient resource error when native rendering resumes', () => {
  mount();
  act(() => mock.instances[0].emit('load'));
  act(() => mock.instances[0].emit('error'));
  expect(screen.getByRole('button', { name: 'Retry map' })).toBeDefined();
  act(() => mock.instances[0].emit('idle'));
  expect(screen.queryByRole('button', { name: 'Retry map' })).toBeNull();
});
