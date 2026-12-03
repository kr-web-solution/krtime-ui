"use client";

import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import "leaflet/dist/leaflet.css";

const DEFAULT_CENTER: L.LatLngExpression = [13.0827, 80.2707]; // Chennai

const pinIcon = L.divIcon({
  className: "",
  html: `<span style="display:block;width:18px;height:18px;border-radius:50%;background:#e11d2e;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></span>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

type Props = {
  lat: string;
  lng: string;
  radiusM: string;
  disabled?: boolean;
  onChange: (lat: number, lng: number) => void;
};

export function LocationMapPicker({ lat, lng, radiusM, disabled, onChange }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  const disabledRef = useRef(disabled);

  onChangeRef.current = onChange;
  disabledRef.current = disabled;

  const position = useMemo(() => {
    const la = Number(lat);
    const ln = Number(lng);
    if (Number.isFinite(la) && Number.isFinite(ln) && lat.trim() && lng.trim()) {
      return { lat: la, lng: ln };
    }
    return null;
  }, [lat, lng]);

  const radius = Math.max(10, Number(radiusM) || 100);

  // Init map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (disabledRef.current) return;
      onChangeRef.current(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;

    // Leaflet needs a resize after layout
    const t = window.setTimeout(() => map.invalidateSize(), 80);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  // Sync pin + geofence circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!position) {
      markerRef.current?.remove();
      circleRef.current?.remove();
      markerRef.current = null;
      circleRef.current = null;
      return;
    }

    const latlng: L.LatLngExpression = [position.lat, position.lng];

    if (!markerRef.current) {
      const marker = L.marker(latlng, {
        icon: pinIcon,
        draggable: !disabledRef.current,
      }).addTo(map);
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        onChangeRef.current(p.lat, p.lng);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(latlng);
      if (markerRef.current.dragging) {
        if (disabled) markerRef.current.dragging.disable();
        else markerRef.current.dragging.enable();
      }
    }

    if (!circleRef.current) {
      circleRef.current = L.circle(latlng, {
        radius,
        color: "#e11d2e",
        weight: 2,
        opacity: 0.7,
        fillColor: "#e11d2e",
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(latlng);
      circleRef.current.setRadius(radius);
    }

    map.setView(latlng, Math.max(map.getZoom(), 16));
    window.setTimeout(() => map.invalidateSize(), 50);
  }, [position, radius, disabled]);

  return (
    <div className="overflow-hidden rounded-control border border-border">
      <div ref={containerRef} className="h-56 w-full sm:h-64 lg:h-72 z-0" />
      <p className="border-t border-border bg-surface-2 px-3 py-2 text-xs text-muted">
        {disabled
          ? "Map preview (OpenStreetMap)"
          : "Click the map to set the office pin, or drag the marker. Circle = geofence radius."}
      </p>
    </div>
  );
}
