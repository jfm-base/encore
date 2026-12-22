import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countries50 from 'world-atlas/countries-50m.json';
import type { Pin } from '../core/stats';
import { KIND_COLOR, KINDS, type MapStyle } from '../core/types';
import { isDark as dark } from '../state/theme';

maplibregl.setWorkerUrl(workerUrl);

const topo = countries50 as unknown as Topology<{ countries: GeometryCollection }>;
/**
 * Natural Earth rings that cross the antimeridian (Russia, Fiji…) jump from +180 to −180,
 * which a flat renderer fills straight across the globe. Make longitudes continuous; a
 * ring that then fails to close (Antarctica) goes round a pole, so close it over the pole.
 */
export function unwrapRing(ring: number[][]): number[][] {
  const out: number[][] = [];
  let shift = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lng, lat] = ring[i];
    if (i > 0) {
      const d = lng + shift - out[i - 1][0];
      if (d > 180) shift -= 360; else if (d < -180) shift += 360;
    }
    out.push([lng + shift, lat]);
  }
  const first = out[0], last = out[out.length - 1];
  if (Math.abs(last[0] - first[0]) > 180) {
    const pole = first[1] + last[1] < 0 ? -90 : 90;
    out.push([last[0], pole], [first[0], pole], first);
  }
  return out;
}
const unwrapGeometry = (g: GeoJSON.Geometry): GeoJSON.Geometry =>
  g.type === 'Polygon' ? { ...g, coordinates: g.coordinates.map(unwrapRing) }
    : g.type === 'MultiPolygon' ? { ...g, coordinates: g.coordinates.map((p) => p.map(unwrapRing)) } : g;
const unwrapLines = (g: GeoJSON.MultiLineString): GeoJSON.MultiLineString => ({
  ...g,
  // Split border lines at the jump instead of drawing across the globe.
  coordinates: g.coordinates.flatMap((line) => {
    const parts: number[][][] = [[]];
    line.forEach((pt, i) => {
      if (i > 0 && Math.abs(pt[0] - line[i - 1][0]) > 180) parts.push([]);
      parts[parts.length - 1].push(pt);
    });
    return parts.filter((x) => x.length > 1);
  }),
});

let landCache: { land: GeoJSON.FeatureCollection; borders: GeoJSON.MultiLineString } | null = null;
const land = () => {
  if (!landCache) {
    const fc = feature(topo, topo.objects.countries) as unknown as GeoJSON.FeatureCollection;
    landCache = {
      land: { ...fc, features: fc.features.map((f) => ({ ...f, geometry: unwrapGeometry(f.geometry) })) },
      borders: unwrapLines(mesh(topo, topo.objects.countries, (a, b) => a !== b) as unknown as GeoJSON.MultiLineString),
    };
  }
  return landCache;
};


const PALETTE = {
  dark: { ocean: '#070b14', land: '#1a2130', border: '#2c3547', coast: '#323d52', stroke: '#0b0f18' },
  light: { ocean: '#d9e2ec', land: '#f6f6f2', border: '#d3d6d9', coast: '#c4ccd4', stroke: '#ffffff' },
};

/** Offline style drawn from the bundled Natural Earth outlines: always works, no tiles. */
function minimalStyle(): StyleSpecification {
  const c = dark() ? PALETTE.dark : PALETTE.light;
  const { land: l, borders } = land();
  return {
    version: 8,
    projection: { type: 'globe' },
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0], 'sky-color': c.ocean, 'horizon-color': dark() ? '#1d3b6b' : '#ffffff', 'fog-color': c.ocean },
    sources: {
      land: { type: 'geojson', data: l },
      borders: { type: 'geojson', data: { type: 'Feature', geometry: borders, properties: {} } },
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': c.ocean } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': c.land } },
      { id: 'coast', type: 'line', source: 'land', paint: { 'line-color': c.coast, 'line-width': 0.6 } },
      { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': c.border, 'line-width': 0.6 } },
    ],
  };
}

/** Street-level detail from OpenFreeMap (free, no key). Needs a connection. */
const detailedStyle = () => `https://tiles.openfreemap.org/styles/${dark() ? 'dark' : 'positron'}`;

const pinsGeoJSON = (pins: Pin[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: pins.map((p) => ({
    type: 'Feature',
    id: undefined,
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    properties: { venueId: p.venue.id, kind: p.kind, n: p.events.length, name: p.venue.name },
  })),
});

const colorMatch = ['match', ['get', 'kind'], ...KINDS.flatMap((k) => [k, KIND_COLOR[k]]), '#999'] as unknown as maplibregl.ExpressionSpecification;

function addPinLayers(map: maplibregl.Map, data: GeoJSON.FeatureCollection) {
  if (map.getSource('pins')) return;
  const stroke = dark() ? PALETTE.dark.stroke : PALETTE.light.stroke;
  map.addSource('pins', { type: 'geojson', data });
  const radius = ['+', 4.5, ['*', 1.6, ['sqrt', ['get', 'n']]]] as unknown as maplibregl.ExpressionSpecification;
  map.addLayer({ id: 'pin-glow', type: 'circle', source: 'pins', paint: { 'circle-color': colorMatch, 'circle-radius': ['*', 2.6, radius] as unknown as maplibregl.ExpressionSpecification, 'circle-blur': 1, 'circle-opacity': 0.45, 'circle-pitch-alignment': 'map' } });
  map.addLayer({ id: 'pins', type: 'circle', source: 'pins', paint: { 'circle-color': colorMatch, 'circle-radius': radius, 'circle-stroke-color': stroke, 'circle-stroke-width': 1.5, 'circle-pitch-alignment': 'map' } });
}

/**
 * First view: if every pin is in one region, fit them; otherwise turn the globe
 * to face the venue of the most recent event.
 */
function frame(map: maplibregl.Map, pins: Pin[]) {
  if (pins.length === 1) { map.jumpTo({ center: [pins[0].lng, pins[0].lat], zoom: 3 }); return; }
  const lngs = pins.map((p) => p.lng), lats = pins.map((p) => p.lat);
  const spanLng = Math.max(...lngs) - Math.min(...lngs), spanLat = Math.max(...lats) - Math.min(...lats);
  if (spanLng < 70 && spanLat < 45) {
    const b = new maplibregl.LngLatBounds();
    for (const p of pins) b.extend([p.lng, p.lat]);
    const cam = map.cameraForBounds(b, { padding: 50, maxZoom: 7 });
    if (cam) { map.jumpTo(cam); return; }
  }
  const latest = [...pins].sort((a, b) => (b.events[0]?.date ?? '').localeCompare(a.events[0]?.date ?? ''))[0];
  map.jumpTo({ center: [latest.lng, Math.max(-50, Math.min(50, latest.lat - 10))], zoom: 1.15 });
}

export function WorldMap({ pins, styleChoice, onPick, height, focus, padTop = 0 }: {
  pins: Pin[]; styleChoice: MapStyle; onPick: (venueId: string) => void; height: string; focus?: { lng: number; lat: number; zoom?: number }; padTop?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const data = useMemo(() => pinsGeoJSON(pins), [pins]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [failed, setFailed] = useState(false);
  const fitted = useRef(false);

  useEffect(() => {
    if (!el.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: el.current,
        style: styleChoice === 'detailed' ? detailedStyle() : minimalStyle(),
        center: focus ? [focus.lng, focus.lat] : [10, 30],
        zoom: focus?.zoom ?? 1.1,
        attributionControl: styleChoice === 'detailed' ? { compact: true } : false,
        dragRotate: false,
        pitchWithRotate: false,
        renderWorldCopies: false,
        fadeDuration: 0,
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    if (padTop) map.setPadding({ top: padTop, bottom: 0, left: 0, right: 0 });
    const onStyle = () => {
      if (styleChoice === 'detailed') map.setProjection({ type: 'globe' });
      addPinLayers(map, dataRef.current);
    };
    map.on('style.load', onStyle);
    map.on('error', (e) => {
      // A detailed style that can't load (offline): fall back to the bundled one.
      if (styleChoice === 'detailed' && !map.isStyleLoaded() && /style|fetch|Failed/i.test(String(e.error?.message))) map.setStyle(minimalStyle());
    });
    map.on('click', 'pins', (e) => {
      const id = e.features?.[0]?.properties?.venueId;
      if (id) pickRef.current(String(id));
    });
    map.on('mouseenter', 'pins', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'pins', () => { map.getCanvas().style.cursor = ''; });
    // Fingers are imprecise: a tap near a pin counts.
    map.on('click', (e) => {
      if (map.queryRenderedFeatures(e.point, { layers: ['pins'] }).length) return;
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]];
      const near = map.getLayer('pins') ? map.queryRenderedFeatures(box, { layers: ['pins'] }) : [];
      const id = near[0]?.properties?.venueId;
      if (id) pickRef.current(String(id));
    });
    // Restyle when the theme changes (Settings, or the phone's appearance under System).
    let shown = dark();
    const watch = new MutationObserver(() => {
      if (dark() === shown) return;
      shown = dark();
      map.setStyle(styleChoice === 'detailed' ? detailedStyle() : minimalStyle());
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { watch.disconnect(); map.remove(); mapRef.current = null; fitted.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleChoice]);

  // Update pins, and frame them the first time there are any.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      (map.getSource('pins') as GeoJSONSource | undefined)?.setData(data);
      if (!fitted.current && !focus && pins.length) {
        fitted.current = true;
        frame(map, pins);
      }
    };
    if (map.isStyleLoaded() && map.getSource('pins')) apply(); else map.once('idle', apply);
  }, [data, pins, focus]);

  useEffect(() => {
    if (focus && mapRef.current) mapRef.current.easeTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 4, duration: 600 });
  }, [focus]);

  if (failed) return <div className="map-fallback" style={{ height }}>The map needs WebGL, which isn't available here.</div>;
  return <div ref={el} className="map" style={{ height }} />;
}
