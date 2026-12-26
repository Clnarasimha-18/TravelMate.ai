import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useTheme } from '../../modules/theme/ThemeContext';

export interface FreeMapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  label?: string;
  color?: string;
  kind?: 'primary' | 'attraction' | 'stop';
  selected?: boolean;
  onClick?: () => void;
}

export interface FreeMapPolyline {
  id: string;
  points: Array<{ lat: number; lng: number }>;
  color?: string;
  weight?: number;
  opacity?: number;
  dashed?: boolean;
  onClick?: () => void;
}

interface FreeInteractiveMapProps {
  center: { lat: number; lng: number };
  zoom?: number;
  markers: FreeMapMarker[];
  polylines?: FreeMapPolyline[];
  fitBoundsKey?: number | string;
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
  ariaLabel?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function createPinIcon(marker: FreeMapMarker): L.DivIcon {
  const isPrimary = marker.kind === 'primary';
  const size = isPrimary ? 34 : marker.selected ? 32 : 26;
  const bg = marker.color ?? (isPrimary ? '#047857' : '#a67c37');
  const ring = marker.selected ? '0 0 0 4px rgba(131, 207, 167, 0.45)' : '0 2px 8px rgba(0,0,0,0.32)';
  const inner = escapeHtml(marker.label ?? (isPrimary ? '★' : '●'));
  const fontSize = isPrimary ? 15 : 11;

  return L.divIcon({
    className: 'tm-leaflet-pin',
    html: `<div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${bg};
      border:2.5px solid #ffffff;
      box-shadow:${ring};
      display:flex;
      align-items:center;
      justify-content:center;
      color:#ffffff;
      font-weight:700;
      font-size:${fontSize}px;
      line-height:1;
      transform:translate(-50%, -50%);
      cursor:pointer;
    ">${inner}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/**
 * 100% free interactive OpenStreetMap component powered by Leaflet.
 * Requires no API key, no billing account, and respects dark/light theme.
 */
export function FreeInteractiveMap({
  center,
  zoom = 13,
  markers,
  polylines = [],
  fitBoundsKey,
  onMapClick,
  className = 'h-[420px] w-full',
  ariaLabel = 'Interactive OpenStreetMap',
}: FreeInteractiveMapProps) {
  const { resolvedTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      scrollWheelZoom: true,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6)),
      );
    });

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    // Ensure proper layout after CSS/tab transitions
    const timer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render markers and polylines when data changes
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const line of polylines) {
      if (line.points.length < 2) continue;
      const latLngs: L.LatLngExpression[] = line.points.map((p) => [p.lat, p.lng]);
      const poly = L.polyline(latLngs, {
        color: line.color ?? '#2f7354',
        weight: line.weight ?? 3,
        opacity: line.opacity ?? 0.85,
        dashArray: line.dashed ? '7 7' : undefined,
      }).addTo(group);
      if (line.onClick) {
        poly.on('click', line.onClick);
      }
    }

    for (const m of markers) {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue;
      const leafMarker = L.marker([m.lat, m.lng], {
        icon: createPinIcon(m),
        zIndexOffset: m.kind === 'primary' ? 1000 : m.selected ? 500 : 100,
      }).addTo(group);

      const safeTitle = escapeHtml(m.title);
      const safeSub = m.subtitle ? `<div style="font-size:11px;opacity:0.78;margin-top:2px;">${escapeHtml(m.subtitle)}</div>` : '';
      leafMarker.bindTooltip(
        `<div style="font-family:inherit;"><strong>${safeTitle}</strong>${safeSub}</div>`,
        { direction: 'top', offset: [0, -14] },
      );

      if (m.onClick) {
        leafMarker.on('click', m.onClick);
      }
    }
  }, [markers, polylines]);

  // Fit bounds when markers count/key changes or center changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const valid = markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
    if (valid.length >= 2) {
      const bounds = L.latLngBounds(valid.map((m) => [m.lat, m.lng] as L.LatLngExpression));
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
    } else if (valid.length === 1) {
      map.setView([valid[0].lat, valid[0].lng], zoom);
    } else {
      map.setView([center.lat, center.lng], zoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitBoundsKey, markers.length, center.lat, center.lng, zoom]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={ariaLabel}
      data-testid="free-osm-map"
      className={`tm-osm-container relative overflow-hidden rounded-xl border border-line ${
        resolvedTheme === 'dark' ? 'tm-osm-dark' : ''
      } ${className}`}
    />
  );
}
