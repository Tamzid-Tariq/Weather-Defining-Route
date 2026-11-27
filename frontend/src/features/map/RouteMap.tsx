import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { PreviewRoute, Heatmap } from '../../api/preview';
import { buildRouteLayers, localStyle, riskZoneLayers } from './layers';
import { riskMetadata } from '../../domain/risk';
import CheckpointDetails from '../results/CheckpointDetails';
import {
  bindForecast,
  buildHeatmapFeatures,
  type ForecastStore,
} from '../heatmap/forecast';
import ForecastControls from '../heatmap/ForecastControls';

maplibregl.setWorkerUrl(workerUrl);

interface Props {
  mapFirst?: boolean;
  onModeChange?: (mode: 'trip' | 'forecast') => void;
  routes: PreviewRoute[];
  selectedId: string;
  liveBasemap: boolean;
  onSelect: (id: string) => void;
  timeZone?: string;
  selectedCheckpoint?: number | null;
  onCheckpointSelect?: (index: number | null) => void;
  heatmap?: Heatmap | null;
  forecastStore?: ForecastStore;
}

export default function RouteMap({
  mapFirst = false,
  onModeChange,
  routes,
  selectedId,
  liveBasemap,
  onSelect,
  timeZone = 'UTC',
  selectedCheckpoint = null,
  onCheckpointSelect,
  heatmap = null,
  forecastStore,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const selection = useRef(onSelect);
  const checkpointSelection = useRef(onCheckpointSelect);
  const modeCallback = useRef(onModeChange);
  modeCallback.current = onModeChange;
  checkpointSelection.current = onCheckpointSelect;
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'trip' | 'forecast'>('trip');
  const viewMode = useRef(mode);
  viewMode.current = mode;
  const displayBounds = useRef<maplibregl.LngLatBounds | null>(null);
  const forecastData = useRef(heatmap);
  forecastData.current = heatmap;
  const routeBounds = useRef<maplibregl.LngLatBounds | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const padding = (defaultValue = 40) => {
    if (!mapFirst) return defaultValue;
    const width = container.current?.clientWidth || window.innerWidth;
    const height = container.current?.clientHeight || window.innerHeight;
    return {
      top: Math.min(190, height * 0.28),
      bottom: Math.min(180, height * 0.3),
      left: width >= 1024 ? 380 : 24,
      right: width < 640 ? 72 : 24,
    };
  };
  selection.current = onSelect;
  useEffect(() => {
    if (!container.current) return;
    setFailed(false);
    setReady(false);
    let instance: maplibregl.Map;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        style: liveBasemap
          ? 'https://tiles.openfreemap.org/styles/liberty'
          : localStyle,
        center: [-85, 42],
        zoom: 4,
        attributionControl: false,
      });
    } catch {
      setFailed(true);
      return;
    }
    map.current = instance;
    let disposed = false;
    let removed = false;
    let contextLost = false;
    let overlaysReady = false;
    const initializationTimer = window.setTimeout(() => {
      if (disposed) return;
      setFailed(true);
      setReady(false);
      disposed = true;
      removed = true;
      instance.remove();
      map.current = null;
    }, 8000);
    instance.addControl(new maplibregl.NavigationControl(), 'top-right');
    instance.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution: liveBasemap
          ? 'Routing © TomTom · Weather by Open-Meteo'
          : 'Synthetic local routes · No basemap tiles',
      }),
      'bottom-right',
    );
    instance.on('load', () => {
      if (disposed) return;
      window.clearTimeout(initializationTimer);
      try {
        instance.addSource('trip-routes', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        instance.addSource('trip-zones', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        instance.addSource('trip-endpoints', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        instance.addSource('trip-checkpoints', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        instance.addSource('forecast-areas', {
          type: 'geojson',
          promoteId: 'cell_id',
          data: { type: 'FeatureCollection', features: [] },
        });
        for (const [name, letter, color] of [
          ['origin', 'O', '#0f766e'],
          ['destination', 'D', '#9f1239'],
          ...Object.entries(riskMetadata).map(([level, data]) => [
            `risk-${level}`,
            data.symbol,
            data.color,
          ]),
        ]) {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 48;
          const drawing = canvas.getContext('2d');
          if (!drawing) continue;
          drawing.beginPath();
          drawing.arc(24, 24, 19, 0, Math.PI * 2);
          drawing.fillStyle = color;
          drawing.fill();
          drawing.lineWidth = 4;
          drawing.strokeStyle = '#ffffff';
          drawing.stroke();
          drawing.fillStyle = [
            'risk-low',
            'risk-moderate',
            'risk-high',
            'risk-unknown',
          ].includes(name)
            ? '#0f172a'
            : '#ffffff';
          drawing.font = 'bold 22px sans-serif';
          drawing.textAlign = 'center';
          drawing.textBaseline = 'middle';
          drawing.fillText(letter, 24, 25);
          instance.addImage(name, drawing.getImageData(0, 0, 48, 48));
        }
        instance.addLayer({
          id: 'route-casing',
          type: 'line',
          source: 'trip-routes',
          paint: {
            'line-color': '#fff',
            'line-width': ['case', ['get', 'selected'], 10, 6],
          },
        });
        instance.addLayer({
          id: 'route-lines',
          type: 'line',
          source: 'trip-routes',
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['case', ['get', 'selected'], 6, 3],
            'line-opacity': ['case', ['get', 'selected'], 1, 0.7],
          },
        });
        for (const layer of riskZoneLayers) instance.addLayer(layer);
        instance.addLayer({
          id: 'endpoint-markers',
          type: 'symbol',
          source: 'trip-endpoints',
          layout: {
            'icon-image': ['get', 'marker'],
            'icon-size': 0.65,
            'icon-allow-overlap': true,
          },
        });
        instance.addLayer(
          {
            id: 'checkpoint-dots',
            type: 'circle',
            source: 'trip-checkpoints',
            maxzoom: 7,
            paint: {
              'circle-color': ['get', 'color'],
              'circle-radius': 4,
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 1,
            },
          },
          'endpoint-markers',
        );
        instance.addLayer(
          {
            id: 'checkpoint-icons',
            type: 'symbol',
            source: 'trip-checkpoints',
            minzoom: 7,
            layout: {
              'icon-image': ['get', 'marker'],
              'icon-size': 0.55,
              'icon-allow-overlap': true,
            },
          },
          'endpoint-markers',
        );
        instance.addLayer(
          {
            id: 'forecast-fill',
            type: 'fill',
            source: 'forecast-areas',
            layout: { visibility: 'none' },
            paint: {
              'fill-color': [
                'coalesce',
                ['feature-state', 'color'],
                riskMetadata.unknown.color,
              ],
              'fill-opacity': 0.4,
            },
          },
          'route-casing',
        );
        instance.addLayer(
          {
            id: 'forecast-outline',
            type: 'line',
            source: 'forecast-areas',
            layout: { visibility: 'none' },
            paint: {
              'line-color': [
                'case',
                ['boolean', ['feature-state', 'unknown'], true],
                '#334155',
                '#64748b',
              ],
              'line-width': [
                'case',
                ['boolean', ['feature-state', 'unknown'], true],
                1.5,
                0.4,
              ],
            },
          },
          'route-casing',
        );
        for (const layer of ['checkpoint-dots', 'checkpoint-icons']) {
          instance.on('click', layer, (event) => {
            const index = event.features?.[0]?.properties?.checkpoint_index;
            if (typeof index === 'number') checkpointSelection.current?.(index);
          });
          instance.on('mouseenter', layer, () => {
            instance.getCanvas().style.cursor = 'pointer';
          });
          instance.on('mouseleave', layer, () => {
            instance.getCanvas().style.cursor = '';
          });
        }
        instance.on('click', (event) => {
          if (
            instance.queryRenderedFeatures(event.point, {
              layers: ['checkpoint-dots', 'checkpoint-icons'],
            }).length === 0
          )
            checkpointSelection.current?.(null);
        });
        instance.on('click', 'route-lines', (event) => {
          if (
            instance.queryRenderedFeatures(event.point, {
              layers: ['checkpoint-dots', 'checkpoint-icons'],
            }).length
          )
            return;
          const id = event.features?.[0]?.properties?.route_id;
          if (typeof id === 'string') selection.current(id);
        });
        instance.on('mouseenter', 'route-lines', () => {
          instance.getCanvas().style.cursor = 'pointer';
        });
        instance.on('mouseleave', 'route-lines', () => {
          instance.getCanvas().style.cursor = '';
        });
        overlaysReady = true;
        setReady(true);
        setFailed(false);
      } catch {
        setReady(false);
        setFailed(true);
      }
    });
    instance.on('error', () => setFailed(true));
    instance.on('webglcontextlost', () => {
      contextLost = true;
      setReady(false);
      setFailed(true);
    });
    instance.on('webglcontextrestored', () => {
      if (!disposed) setAttempt((value) => value + 1);
    });
    instance.on('idle', () => {
      if (disposed || contextLost || !overlaysReady) return;
      setFailed(false);
      const rendered = instance.queryRenderedFeatures(undefined, {
        layers: ['route-lines'],
      });
      instance.getCanvas().dataset.renderedRouteCount = String(
        new Set(rendered.map((feature) => feature.properties?.route_id)).size,
      );
      instance.getCanvas().dataset.renderedEndpointCount = String(
        instance.queryRenderedFeatures(undefined, { layers: ['endpoint-markers'] })
          .length,
      );
      instance.getCanvas().dataset.renderedCheckpointCount = String(
        new Set(
          instance
            .queryRenderedFeatures(undefined, {
              layers: ['checkpoint-dots', 'checkpoint-icons'],
            })
            .map((feature) => feature.properties?.checkpoint_index),
        ).size,
      );
      instance.getCanvas().dataset.renderedCheckpoints = JSON.stringify(
        instance
          .queryRenderedFeatures(undefined, {
            layers: ['checkpoint-dots', 'checkpoint-icons'],
          })
          .filter((feature) => feature.geometry.type === 'Point')
          .map((feature) => {
            const point =
              feature.geometry.type === 'Point'
                ? instance.project([
                    feature.geometry.coordinates[0],
                    feature.geometry.coordinates[1],
                  ])
                : { x: 0, y: 0 };
            return {
              index: feature.properties?.checkpoint_index,
              x: point.x,
              y: point.y,
            };
          }),
      );
      const cells = forecastData.current?.cells ?? [];
      instance.getCanvas().dataset.renderedCellCount = String(
        new Set(
          instance
            .queryRenderedFeatures(undefined, { layers: ['forecast-fill'] })
            .map((feature) => feature.id),
        ).size,
      );
      instance.getCanvas().dataset.forecastStateLevels = JSON.stringify(
        cells.map(
          (cell) =>
            instance.getFeatureState({ source: 'forecast-areas', id: cell.id }).level ??
            null,
        ),
      );
    });
    const observer = new ResizeObserver(() => {
      if (disposed) return;
      if (
        mapFirst &&
        (!container.current?.clientWidth || !container.current?.clientHeight)
      )
        return;
      instance.resize();
      if (displayBounds.current && !displayBounds.current.isEmpty())
        instance.fitBounds(displayBounds.current, {
          padding: padding(),
          maxZoom: 11,
          duration: 0,
        });
    });
    observer.observe(container.current);
    return () => {
      disposed = true;
      window.clearTimeout(initializationTimer);
      observer.disconnect();
      if (!removed) instance.remove();
      map.current = null;
      setReady(false);
    };
  }, [liveBasemap, attempt]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const layers = buildRouteLayers(routes, selectedId);
    (instance.getSource('trip-routes') as GeoJSONSource).setData(layers.routes);
    (instance.getSource('trip-zones') as GeoJSONSource).setData(layers.zones);
    const selectedRoute = routes.find((route) => route.id === selectedId);
    (instance.getSource('trip-checkpoints') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: (selectedRoute?.checkpoints ?? []).map((point) => ({
        type: 'Feature',
        id: point.index,
        geometry: { type: 'Point', coordinates: point.coordinates },
        properties: {
          checkpoint_index: point.index,
          color: riskMetadata[point.risk?.level ?? 'unknown'].color,
          marker: `risk-${point.risk?.level ?? 'unknown'}`,
        },
      })),
    });
    const geometry = routes[0]?.geometry.coordinates;
    (instance.getSource('trip-endpoints') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: geometry
        ? [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: geometry[0] },
              properties: { marker: 'origin' },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: geometry[geometry.length - 1] },
              properties: { marker: 'destination' },
            },
          ]
        : [],
    });
    const bounds = new maplibregl.LngLatBounds();
    for (const route of routes)
      for (const point of route.geometry.coordinates) bounds.extend(point);
    routeBounds.current = bounds;
    if (viewMode.current === 'trip') displayBounds.current = bounds;
    if (!bounds.isEmpty() && viewMode.current === 'trip')
      instance.fitBounds(bounds, { padding: padding(), maxZoom: 11, duration: 0 });
    const canvas = instance.getCanvas();
    canvas.dataset.routeCount = String(layers.routes.features.length);
    canvas.dataset.zoneCount = String(layers.zones.features.length);
    canvas.dataset.selectedRoute = selectedId;
    canvas.dataset.tripSourceUpdates = String(
      Number(canvas.dataset.tripSourceUpdates ?? 0) + 1,
    );
  }, [ready, routes, selectedId]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    (instance.getSource('forecast-areas') as GeoJSONSource).setData(
      heatmap
        ? buildHeatmapFeatures(heatmap)
        : { type: 'FeatureCollection', features: [] },
    );
    const canvas = instance.getCanvas();
    canvas.dataset.forecastSourceUpdates = String(
      Number(canvas.dataset.forecastSourceUpdates ?? 0) + 1,
    );
  }, [ready, heatmap]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || !heatmap || !forecastStore) return;
    return bindForecast(instance, heatmap, forecastStore, (hour, elapsed) => {
      const canvas = instance.getCanvas();
      canvas.dataset.forecastHour = String(hour);
      if (elapsed !== null) canvas.dataset.forecastTimingMs = String(elapsed);
    });
  }, [ready, heatmap, forecastStore]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    for (const layer of ['forecast-fill', 'forecast-outline'])
      instance.setLayoutProperty(
        layer,
        'visibility',
        mode === 'forecast' ? 'visible' : 'none',
      );
    for (const layer of [
      'risk-zones',
      'no-travel-center',
      'unknown-zones',
      'checkpoint-dots',
      'checkpoint-icons',
    ])
      instance.setLayoutProperty(
        layer,
        'visibility',
        mode === 'trip' ? 'visible' : 'none',
      );
    instance.getCanvas().dataset.forecastMode = mode;
    const bounds =
      mode === 'forecast' && heatmap
        ? new maplibregl.LngLatBounds()
        : routeBounds.current;
    if (mode === 'forecast' && heatmap && bounds)
      for (const cell of heatmap.cells)
        for (const ring of cell.geometry.coordinates)
          for (const point of ring) bounds.extend(point);
    displayBounds.current = bounds;
    if (bounds && !bounds.isEmpty())
      instance.fitBounds(bounds, { padding: padding(30), maxZoom: 11, duration: 0 });
  }, [ready, mode, heatmap]);

  useEffect(() => {
    setMode('trip');
    modeCallback.current?.('trip');
  }, [heatmap]);

  const activePoint = routes
    .find((route) => route.id === selectedId)
    ?.checkpoints.find((point) => point.index === selectedCheckpoint);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || !activePoint) return;
    const node = document.createElement('div');
    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      maxWidth: '320px',
    })
      .setLngLat(activePoint.coordinates)
      .setDOMContent(node)
      .addTo(instance);
    let closing = false;
    popup.on('close', () => {
      if (!closing) checkpointSelection.current?.(null);
    });
    setPopupNode(node);
    instance.flyTo({
      center: activePoint.coordinates,
      zoom: Math.max(instance.getZoom(), 7),
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200,
    });
    return () => {
      closing = true;
      popup.remove();
      setPopupNode(null);
    };
  }, [ready, activePoint]);

  return (
    <section
      aria-label="All route alternatives on a map"
      className="route-map min-w-0"
      data-mode={mode}
      onKeyDown={(event) => {
        if (event.key === 'Escape') checkpointSelection.current?.(null);
      }}
    >
      {heatmap && (
        <div
          role="group"
          aria-label="Map weather mode"
          className="map-mode flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
        >
          {(['trip', 'forecast'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                modeCallback.current?.(value);
                if (value === 'forecast') checkpointSelection.current?.(null);
                if (window.matchMedia('(max-width: 639px)').matches)
                  container.current
                    ?.closest('.planner-workspace')
                    ?.scrollIntoView({ block: 'start' });
              }}
              className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm aria-pressed:border-slate-700 aria-pressed:bg-slate-100 focus-visible:ring-2 focus-visible:ring-slate-600"
            >
              {value === 'trip'
                ? mapFirst
                  ? 'Trip risk'
                  : 'Trip risk (at ETA)'
                : 'Forecast heatmap'}
            </button>
          ))}
        </div>
      )}
      <p className="map-context text-xs text-slate-700">
        {liveBasemap
          ? 'OpenFreeMap basemap · all route alternatives'
          : 'Local geometry map · no basemap tiles'}{' '}
        · O: Origin · D: Destination · Select a line or a route button below.
      </p>
      <div
        ref={container}
        className="native-map h-80 w-full overflow-hidden rounded-xl border border-slate-200"
      />
      {(mode === 'forecast' || failed) && heatmap && forecastStore && (
        <ForecastControls
          heatmap={heatmap}
          store={forecastStore}
          timeZone={timeZone}
          compact={mapFirst}
        />
      )}
      {popupNode &&
        activePoint &&
        createPortal(
          <CheckpointDetails
            point={activePoint}
            timeZone={timeZone}
            onClose={() => checkpointSelection.current?.(null)}
          />,
          popupNode,
        )}
      {!ready && !failed && (
        <p role="status" className="mt-2 text-sm">
          Loading route map…
        </p>
      )}
      {failed && (
        <div role="status" className="mt-2 text-sm text-slate-900">
          Map resources are unavailable. Route and checkpoint values remain available
          below.
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="ml-2 min-h-11 rounded-lg border border-slate-800 px-3 font-semibold focus-visible:ring-2 focus-visible:ring-slate-800"
          >
            Retry map
          </button>
        </div>
      )}
    </section>
  );
}
