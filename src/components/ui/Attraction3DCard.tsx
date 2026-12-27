import { useEffect, useRef, useState, type MouseEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Box, Compass, Download, Image as ImageIcon, MapPin } from 'lucide-react';
import { haversineDistanceKm } from '../../modules/attractions/attractionsLogic';

interface Attraction3DCardProps {
  name: string;
  mainDestinationName: string;
  city: string;
  state: string;
  country?: string;
  categoryLabel?: string;
  latitude: number;
  longitude: number;
  mainLatitude: number;
  mainLongitude: number;
  imageUrl?: string;
  compact?: boolean;
}

/**
 * 100% free interactive 3D preview generated purely from location details + Wikimedia HD photo
 * + free Esri World Imagery satellite tiles (no paid AI image API or billing required).
 * Includes pointer-reactive 3D tilt, floating depth badges, 3D tilted satellite orbit mode,
 * and one-click Download 3D Postcard PNG via HTML5 Canvas.
 */
export function Attraction3DCard({
  name,
  mainDestinationName,
  city,
  state,
  country = 'India',
  categoryLabel = 'Key Attraction',
  latitude,
  longitude,
  mainLatitude,
  mainLongitude,
  imageUrl,
  compact = false,
}: Attraction3DCardProps) {
  const [mode, setMode] = useState<'card' | 'aerial'>(imageUrl ? 'card' : 'aerial');
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const [imgBroken, setImgBroken] = useState(false);
  const mapDivRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  const hasValidImage = Boolean(imageUrl && imageUrl.trim() && !imgBroken);
  const distanceKm = haversineDistanceKm(mainLatitude, mainLongitude, latitude, longitude);

  useEffect(() => {
    setImgBroken(false);
    if (imageUrl && imageUrl.trim()) {
      setMode('card');
    }
  }, [imageUrl]);

  // Mount free Esri World Imagery 3D-tilted satellite preview when in aerial mode
  useEffect(() => {
    if (mode !== 'aerial' || !mapDivRef.current) return;
    const safeLat = Number.isFinite(latitude) ? latitude : 17.385;
    const safeLng = Number.isFinite(longitude) ? longitude : 78.4867;
    if (mapRef.current) {
      mapRef.current.setView([safeLat, safeLng], 16);
      return;
    }
    const map = L.map(mapDivRef.current, {
      center: [safeLat, safeLng],
      zoom: 16,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      dragging: false,
    });
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 18 },
    ).addTo(map);

    L.circleMarker([safeLat, safeLng], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#d4af6a',
      fillOpacity: 1,
    }).addTo(map);

    mapRef.current = map;
    const t = window.setTimeout(() => map.invalidateSize(), 100);
    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
  }, [mode, latitude, longitude]);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    setTilt({
      rx: Number(((0.5 - py) * 14).toFixed(2)),
      ry: Number(((px - 0.5) * 16).toFixed(2)),
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });

  const handleDownload3DSnapshot = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 750;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Luxury dark emerald-gold backdrop
    const bg = ctx.createLinearGradient(0, 0, 1200, 750);
    bg.addColorStop(0, '#0a1612');
    bg.addColorStop(0.55, '#132a21');
    bg.addColorStop(1, '#09110e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1200, 750);

    // Subtle decorative 3D perspective grid lines
    ctx.strokeStyle = 'rgba(212, 175, 106, 0.14)';
    ctx.lineWidth = 1.5;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(600 + i * 70, 420);
      ctx.lineTo(600 + i * 210, 750);
      ctx.stroke();
    }
    for (let y = 440; y <= 750; y += 52) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1200, y);
      ctx.stroke();
    }

    const drawCardFrame = () => {
      // Gold accent border
      ctx.strokeStyle = 'rgba(212, 175, 106, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(48, 48, 1104, 654);

      // Soft bottom vignette for crisp text
      const vig = ctx.createLinearGradient(0, 320, 0, 702);
      vig.addColorStop(0, 'rgba(9, 17, 14, 0)');
      vig.addColorStop(0.6, 'rgba(9, 17, 14, 0.82)');
      vig.addColorStop(1, 'rgba(9, 17, 14, 0.96)');
      ctx.fillStyle = vig;
      ctx.fillRect(48, 320, 1104, 382);

      // Brand + category pill
      ctx.fillStyle = '#d4af6a';
      ctx.font = '600 20px sans-serif';
      ctx.fillText(`TRAVELMATE AI  ·  ${categoryLabel.toUpperCase()}`, 88, 108);

      // Main attraction title
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 54px Georgia, serif';
      ctx.fillText((name || 'Key Attraction').slice(0, 34), 88, 560);

      // Location + distance line
      ctx.fillStyle = '#d1fae5';
      ctx.font = '500 26px sans-serif';
      const loc = [city, state, country].filter(Boolean).join(', ');
      ctx.fillText(loc, 88, 610);

      ctx.fillStyle = '#d4af6a';
      ctx.font = '500 22px monospace';
      ctx.fillText(
        `Main: ${mainDestinationName} (~${distanceKm} km)  |  ${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°`,
        88,
        658,
      );

      const link = document.createElement('a');
      const slug = (name || 'attraction').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      link.download = `${slug}-3d-card.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };

    if (hasValidImage && imageUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(48, 48, 1104, 654);
        ctx.clip();
        const scale = Math.max(1104 / img.width, 654 / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, 48 + (1104 - w) / 2, 48 + (654 - h) / 2, w, h);
        ctx.restore();
        drawCardFrame();
      };
      img.onerror = () => drawCardFrame();
      img.src = imageUrl;
    } else {
      drawCardFrame();
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold">
          <Box className="h-3.5 w-3.5" />
          <span>Interactive 3D Preview (free, auto-generated from location)</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasValidImage && (
            <button
              type="button"
              onClick={() => setMode('card')}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                mode === 'card'
                  ? 'border-accent bg-accent text-white'
                  : 'border-line bg-canvas text-ink-muted hover:text-ink'
              }`}
            >
              <ImageIcon className="h-3 w-3" />
              <span>3D Photo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('aerial')}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
              mode === 'aerial'
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-canvas text-ink-muted hover:text-ink'
            }`}
          >
            <Compass className="h-3 w-3" />
            <span>3D Aerial</span>
          </button>
          <button
            type="button"
            onClick={handleDownload3DSnapshot}
            className="inline-flex items-center gap-1 rounded-md border border-gold/50 bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-muted"
          >
            <Download className="h-3 w-3 text-gold" />
            <span>Download 3D PNG</span>
          </button>
        </div>
      </div>

      {/* Pointer-reactive 3D Stage */}
      <div
        className="w-full"
        style={{ perspective: '1000px' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={resetTilt}
      >
        <div
          className={`relative w-full overflow-hidden rounded-2xl border border-gold/40 bg-[#0b1713] shadow-xl transition-transform duration-150 ease-out ${
            compact ? 'h-48' : 'h-64'
          }`}
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            transformStyle: 'preserve-3d',
          }}
        >
          {mode === 'card' && hasValidImage ? (
            <img
              src={imageUrl}
              alt={name || 'Attraction 3D preview'}
              referrerPolicy="no-referrer"
              onError={() => {
                setImgBroken(true);
                setMode('aerial');
              }}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="relative h-full w-full overflow-hidden bg-[#0b1713]">
              <div
                ref={mapDivRef}
                className="h-[150%] w-[130%] -translate-x-[12%] -translate-y-[18%]"
                style={{
                  transform: 'perspective(650px) rotateX(48deg) scale(1.2)',
                }}
              />
            </div>
          )}

          {/* Specular glare overlay */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.22), transparent 55%)`,
            }}
          />

          {/* Dark readability vignette */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/20" />

          {/* Floating 3D top pill */}
          <div
            className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-black/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-gold backdrop-blur-sm"
            style={{ transform: 'translateZ(26px)' }}
          >
            <span>{categoryLabel}</span>
            <span>·</span>
            <span>3D View</span>
          </div>

          {/* Floating 3D bottom metadata */}
          <div
            className="absolute right-4 bottom-3 left-4 text-white"
            style={{ transform: 'translateZ(30px)' }}
          >
            <div className="font-display text-lg font-semibold leading-tight drop-shadow sm:text-xl">
              {name || 'New Key Attraction'}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-emerald-100/95">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3 text-gold" />
                {[city, state].filter(Boolean).join(', ') || 'Select location'}
              </span>
              <span className="font-mono text-gold">
                ~{distanceKm} km from {mainDestinationName}
              </span>
              <span className="font-mono text-[10px] opacity-80">
                {latitude.toFixed(4)}°, {longitude.toFixed(4)}°
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
