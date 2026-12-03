"use client";

import L from "leaflet";
import { useEffect, useRef } from "react";

import "leaflet/dist/leaflet.css";

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  /** Office HQ pin vs worker GPS pin */
  kind?: "office" | "employee";
  /** Employee appears outside / location unavailable */
  outside?: boolean;
  /** Phone unreachable / heartbeat stale */
  offline?: boolean;
  /** Office geofence radius in meters (drawn as a circle) */
  radiusM?: number | null;
};

export type TrailPoint = { lat: number; lng: number };

type Props = {
  pins: MapPin[];
  /** Optional presence trail polyline (last N GPS points) */
  trail?: TrailPoint[];
  /** Square 1:1 tracking canvas (default) or wide strip */
  aspect?: "square" | "wide";
  /** Highlight / follow this pin id (employee-… or office-…) */
  focusId?: string | null;
  className?: string;
  showLegend?: boolean;
};

const COLORS = {
  office: "#1d4ed8",
  employeeOk: "#0f766e",
  employeeOutside: "#dc2626",
  employeeOffline: "#b45309",
};

export function PresenceMap({
  pins,
  trail = [],
  aspect = "square",
  focusId = null,
  className = "",
  showLegend = true,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView([20.5937, 78.9629], 4);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);
    L.control
      .attribution({ position: "bottomright", prefix: false })
      .addAttribution("&copy; OpenStreetMap")
      .addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(ref.current);

    // Leaflet needs a second pass after flex/aspect layout settles.
    requestAnimationFrame(() => map.invalidateSize({ animate: false }));

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const latLngs: L.LatLngExpression[] = [];
    let focusLatLng: L.LatLngExpression | null = null;

    for (const p of pins) {
      const kind = p.kind ?? "employee";
      const focused = focusId != null && p.id === focusId;
      if (kind === "office") {
        if (p.radiusM != null && p.radiusM > 0) {
          L.circle([p.lat, p.lng], {
            radius: p.radiusM,
            color: COLORS.office,
            weight: focused ? 2.5 : 1.5,
            fillColor: COLORS.office,
            fillOpacity: 0.08,
          })
            .bindPopup(p.label)
            .addTo(layer);
        }
        L.circleMarker([p.lat, p.lng], {
          radius: focused ? 12 : 10,
          color: "#ffffff",
          fillColor: COLORS.office,
          fillOpacity: 1,
          weight: focused ? 3 : 2,
        })
          .bindPopup(p.label)
          .addTo(layer);
      } else {
        const color = p.offline
          ? COLORS.employeeOffline
          : p.outside
            ? COLORS.employeeOutside
            : COLORS.employeeOk;
        L.circleMarker([p.lat, p.lng], {
          radius: focused ? 11 : 8,
          color: focused ? "#111111" : color,
          fillColor: color,
          fillOpacity: 0.95,
          weight: focused ? 3 : 2,
        })
          .bindPopup(p.label)
          .addTo(layer);
        if (focused) {
          focusLatLng = [p.lat, p.lng];
        }
      }
      latLngs.push([p.lat, p.lng]);
    }

    if (trail.length >= 2) {
      const trailLatLngs: L.LatLngExpression[] = trail.map((t) => [t.lat, t.lng]);
      L.polyline(trailLatLngs, {
        color: "#0f766e",
        weight: 3,
        opacity: 0.75,
        dashArray: "6 4",
      }).addTo(layer);
      for (const t of trailLatLngs) {
        latLngs.push(t);
      }
    } else if (trail.length === 1) {
      latLngs.push([trail[0].lat, trail[0].lng]);
    }

    map.invalidateSize({ animate: false });

    if (focusLatLng) {
      map.setView(focusLatLng, Math.max(map.getZoom(), 16), { animate: true });
    } else if (latLngs.length === 1) {
      map.setView(latLngs[0], 16);
    } else if (latLngs.length > 1) {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [40, 40], maxZoom: 17 });
    }
  }, [pins, trail, focusId]);

  const frame =
    aspect === "square"
      ? "aspect-square w-full max-h-[min(72vh,720px)]"
      : "h-64 w-full sm:h-80";

  if (pins.length === 0) {
    return (
      <div
        className={`${frame} flex items-center justify-center rounded-control border border-dashed border-border bg-surface-2 ${className}`}
      >
        <p className="px-4 text-center text-sm text-muted">
          No office or employee pins yet — set office GPS and wait for check-in presence.
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        ref={ref}
        className={`${frame} overflow-hidden rounded-control border border-border bg-surface-2`}
      />
      {showLegend ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-muted sm:text-xs">
          <LegendDot color={COLORS.office} label="Office + geofence" />
          <LegendDot color={COLORS.employeeOk} label="OK" />
          <LegendDot color={COLORS.employeeOutside} label="Outside / GPS off" />
          <LegendDot color={COLORS.employeeOffline} label="Net off" />
        </div>
      ) : null}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ background: color }}
      />
      {label}
    </span>
  );
}
