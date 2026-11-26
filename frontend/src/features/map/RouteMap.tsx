import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { PreviewRoute } from '../../api/preview';
import { buildRouteLayers, localStyle } from './layers';

maplibregl.setWorkerUrl(workerUrl);

interface Props {
  routes: PreviewRoute[];
  selectedId: string;
  liveBasemap: boolean;
  onSelect: (id: string) => void;
}

export default function RouteMap({ routes, selectedId, liveBasemap, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const selection = useRef(onSelect);
  const routeBounds = useRef<maplibregl.LngLatBounds | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  selection.current = onSelect;
  useEffect(() => {
    if (!container.current) return;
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
      for (const [name, letter, color] of [
        ['origin', 'O', '#0f766e'],
        ['destination', 'D', '#9f1239'],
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
        drawing.fillStyle = '#ffffff';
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
      instance.addLayer({
        id: 'risk-zones',
        type: 'line',
        source: 'trip-zones',
        filter: [
          'all',
          ['==', ['get', 'selected'], true],
          ['==', ['get', 'unknown'], false],
        ],
        paint: { 'line-color': ['get', 'color'], 'line-width': 3 },
      });
      instance.addLayer({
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
      });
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
      instance.on('click', 'route-lines', (event) => {
        const id = event.features?.[0]?.properties?.route_id;
        if (typeof id === 'string') selection.current(id);
      });
      instance.on('mouseenter', 'route-lines', () => {
        instance.getCanvas().style.cursor = 'pointer';
      });
      instance.on('mouseleave', 'route-lines', () => {
        instance.getCanvas().style.cursor = '';
      });
      setReady(true);
    });
    instance.on('error', () => setFailed(true));
    instance.on('idle', () => {
      if (!instance.getLayer('route-lines')) return;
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
    });
    const observer = new ResizeObserver(() => {
      instance.resize();
      if (routeBounds.current && !routeBounds.current.isEmpty())
        instance.fitBounds(routeBounds.current, {
          padding: 40,
          maxZoom: 11,
          duration: 0,
        });
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
      setReady(false);
    };
  }, [liveBasemap]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const layers = buildRouteLayers(routes, selectedId);
    (instance.getSource('trip-routes') as GeoJSONSource).setData(layers.routes);
    (instance.getSource('trip-zones') as GeoJSONSource).setData(layers.zones);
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
    if (!bounds.isEmpty())
      instance.fitBounds(bounds, { padding: 40, maxZoom: 11, duration: 0 });
    const canvas = instance.getCanvas();
    canvas.dataset.routeCount = String(layers.routes.features.length);
    canvas.dataset.zoneCount = String(layers.zones.features.length);
    canvas.dataset.selectedRoute = selectedId;
  }, [ready, routes, selectedId]);

  return (
    <section aria-label="All route alternatives on a map" className="mt-5 min-w-0">
      <p className="mb-2 text-xs text-slate-600">
        {liveBasemap
          ? 'OpenFreeMap basemap · all route alternatives'
          : 'Local geometry map · no basemap tiles'}{' '}
        · O: Origin · D: Destination · Select a line or a route button below.
      </p>
      <div
        ref={container}
        className="h-80 w-full overflow-hidden rounded-xl border border-slate-200"
      />
      {!ready && !failed && (
        <p role="status" className="mt-2 text-sm">
          Loading route map…
        </p>
      )}
      {failed && (
        <p role="status" className="mt-2 text-sm text-amber-900">
          Map resources are unavailable. Route and checkpoint values remain available
          below.
        </p>
      )}
    </section>
  );
}
