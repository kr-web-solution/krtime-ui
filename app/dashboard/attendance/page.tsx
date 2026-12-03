"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { DataTable } from "@/components/data-table";
import {
  type MapPin,
  PresenceMap,
  type TrailPoint,
} from "@/components/presence-map";
import { BusyLabel, SoftBusyOverlay, TopProgressBar } from "@/components/busy";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { type Me, hasPerm, isOfficeAdminOnly, normalizeMe } from "@/lib/auth";
import { publicEnv } from "@/lib/env";

type BranchLive = {
  office_id: string;
  office_name: string;
  office_code: string;
  expected: number;
  present: number;
  outside: number;
  net_off: number;
  open_alerts: number;
  missing: number;
  coverage: {
    employee_id: string;
    employee_code: string;
    full_name: string;
    status: string;
  }[];
};

type PresenceTrailEvent = {
  id: string;
  lat: number | null;
  lng: number | null;
  event_type: string;
  occurred_at: string;
};

type LiveSession = {
  id: string;
  employee_id: string;
  office_id: string;
  work_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_assurance: string | null;
  check_out_assurance: string | null;
  status: string;
  source: string;
  total_minutes: number | null;
  late_minutes: number | null;
  flags: string[];
  employee_name: string | null;
  employee_code: string | null;
  employee_email: string | null;
  office_name: string | null;
  office_code: string | null;
  office_lat: number | null;
  office_lng: number | null;
  office_radius_m: number | null;
  duration_minutes: number | null;
  check_in_lat: number | null;
  check_in_lng: number | null;
  check_in_accuracy_m: number | null;
  check_in_gps_status: string | null;
  presence_session_id: string | null;
  presence_state: string | null;
  presence_monitoring_active: boolean | null;
  presence_last_event_at: string | null;
  live_lat: number | null;
  live_lng: number | null;
  live_event_type: string | null;
  presence_signal: string | null;
  distance_m: number | null;
  presence_stale_seconds: number | null;
  net_status: string | null;
  gps_status: string | null;
};

type PresencePatch = {
  type?: string;
  presence_session_id?: string | null;
  attendance_session_id?: string | null;
  employee_id?: string | null;
  office_id?: string | null;
  state?: string | null;
  monitoring_active?: boolean;
  signal?: string | null;
  net?: string | null;
  gps?: string | null;
  lat?: number | null;
  lng?: number | null;
  distance_m?: number | null;
  last_event_at?: string | null;
  last_event_type?: string | null;
  stale_seconds?: number | null;
};

type Employee = {
  id: string;
  employee_code: string;
  full_name: string;
  email?: string | null;
  primary_office_id: string | null;
  employment_status?: string;
};

type Office = {
  id: string;
  name: string;
  code: string;
  lat: number | null;
  lng: number | null;
  geofence_radius_m: number;
};

type PresenceAlert = {
  id: string;
  employee_id: string;
  office_id: string;
  alert_code: string;
  message: string;
  disclaimer: string;
  status: string;
  employee_name?: string | null;
  employee_email?: string | null;
};

/** One row per employee (today's session merged when present). */
type DeskRow = {
  key: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  employee_email: string | null;
  office_id: string | null;
  office_name: string | null;
  office_code: string | null;
  present: boolean;
  session: LiveSession | null;
};

const emptyMark = {
  employee_id: "",
  office_id: "",
  work_date: new Date().toISOString().slice(0, 10),
  check_in_at: "",
  check_out_at: "",
  reason: "",
};

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function fmtMinutes(mins: number | null | undefined): string {
  if (mins == null) return "—";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function coords(lat: number | null | undefined, lng: number | null | undefined): string {
  if (lat == null || lng == null) return "—";
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

function signalLabel(signal: string | null | undefined): string {
  switch (signal) {
    case "OK":
      return "OK";
    case "OUTSIDE":
      return "Outside";
    case "GPS_OFF":
      return "GPS off";
    case "OFFLINE":
      return "Net off";
    case "UNKNOWN":
      return "—";
    default:
      return signal || "—";
  }
}

function netLabel(session: LiveSession | null): string {
  if (!session || session.status !== "OPEN") return "—";
  if (session.net_status === "OFF") return "Off";
  if (session.net_status === "ON") return "On";
  const s = session.presence_signal;
  if (s === "OFFLINE") return "Off";
  if (s === "OK" || s === "OUTSIDE" || s === "GPS_OFF") return "On";
  if (session.presence_monitoring_active) return "On";
  return "—";
}

function gpsLabel(session: LiveSession | null): string {
  if (!session || session.status !== "OPEN") return "—";
  if (session.gps_status === "OFF") return "Off";
  if (session.gps_status === "ON") return "On";
  if (session.gps_status === "UNKNOWN") return "Unknown";
  const s = session.presence_signal;
  if (s === "GPS_OFF") return "Off";
  // Keep last-known GPS meaningful while net is offline
  if (session.live_lat != null || session.check_in_lat != null) return "On";
  if (s === "OFFLINE") return "Unknown";
  return "—";
}

function presentBadge(present: boolean) {
  return present ? (
    <span className="rounded-control bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
      Present
    </span>
  ) : (
    <span className="rounded-control bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">
      Absent
    </span>
  );
}

function pill(text: string, tone: "ok" | "warn" | "danger" | "muted") {
  const cls =
    tone === "ok"
      ? "bg-emerald-50 text-emerald-800"
      : tone === "warn"
        ? "bg-amber-50 text-amber-900"
        : tone === "danger"
          ? "bg-red-50 text-red-800"
          : "bg-surface-2 text-muted";
  return (
    <span className={`rounded-control px-2 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>
  );
}

function netTone(label: string): "ok" | "warn" | "danger" | "muted" {
  if (label === "On") return "ok";
  if (label === "Off") return "danger";
  return "muted";
}

function gpsTone(label: string): "ok" | "warn" | "danger" | "muted" {
  if (label === "On") return "ok";
  if (label === "Off") return "danger";
  if (label === "Unknown") return "warn";
  return "muted";
}

function signalTone(signal: string | null | undefined): "ok" | "warn" | "danger" | "muted" {
  if (signal === "OK") return "ok";
  if (signal === "OUTSIDE" || signal === "OFFLINE") return "danger";
  if (signal === "GPS_OFF") return "warn";
  return "muted";
}

function alertTitle(code: string): string {
  switch (code) {
    case "LOCATION_UNAVAILABLE":
      return "GPS / location off";
    case "HEARTBEAT_MISSED":
      return "No location for ~45s — internet or app may be off";
    case "OUTSIDE_GEOFENCE":
      return "Outside office geofence";
    case "OUTSIDE_SUSPECTED":
      return "Outside suspected (still away)";
    default:
      return code;
  }
}

function isLossAlert(code: string) {
  return (
    code === "OUTSIDE_GEOFENCE" ||
    code === "OUTSIDE_SUSPECTED" ||
    code === "LOCATION_UNAVAILABLE" ||
    code === "HEARTBEAT_MISSED"
  );
}

export default function LiveAttendancePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [alerts, setAlerts] = useState<PresenceAlert[]>([]);
  /** Empty = all offices; otherwise multi-select branch filter */
  const [officeFilters, setOfficeFilters] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [branchKpis, setBranchKpis] = useState<BranchLive[]>([]);
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const [alertToast, setAlertToast] = useState<string | null>(null);
  const knownAlertIds = useRef<Set<string>>(new Set());
  const alertSoundReady = useRef(false);
  const [mark, setMark] = useState(emptyMark);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [query, setQuery] = useState("");
  const [exportFrom, setExportFrom] = useState(
    () => new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
  );
  const [exportTo, setExportTo] = useState(
    () => new Date().toISOString().slice(0, 10),
  );

  const canCorrect = hasPerm(me, "attendance.correct");
  const canManualCheckout = hasPerm(me, "attendance.manual_checkout");
  const canPresence = hasPerm(me, "presence.view");
  const canDeleteSession = Boolean(me?.is_super_admin);
  const canExport = hasPerm(me, "attendance.view");
  const officeScoped = isOfficeAdminOnly(me);
  /** Single-office API param when exactly one branch is selected */
  const officeFilter = officeFilters.length === 1 ? officeFilters[0] : "";
  const matchesOffice = useCallback(
    (id: string | null | undefined) =>
      officeFilters.length === 0 || (id != null && officeFilters.includes(id)),
    [officeFilters],
  );

  function playAlertChime() {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.stop(ctx.currentTime + 0.4);
      alertSoundReady.current = true;
    } catch {
      // autoplay / unsupported
    }
  }

  async function exportAttendanceCsv() {
    setBusy("export");
    setError(null);
    setMsg(null);
    try {
      const params = new URLSearchParams({
        from_date: exportFrom,
        to_date: exportTo,
      });
      if (officeFilter) params.set("office_id", officeFilter);
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("krtime_access")
          : null;
      const { publicEnv } = await import("@/lib/env");
      const res = await fetch(
        `${publicEnv.apiUrl}/api/v1/reports/attendance?${params}`,
        {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance_${exportFrom}_${exportTo}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg("Attendance CSV downloaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  const openSessions = useMemo(
    () => sessions.filter((s) => s.status === "OPEN"),
    [sessions],
  );
  const closedSessions = useMemo(
    () => sessions.filter((s) => s.status !== "OPEN"),
    [sessions],
  );

  const officeNameById = useMemo(() => {
    const m = new Map<string, Office>();
    for (const o of offices) m.set(o.id, o);
    return m;
  }, [offices]);

  /** All employees for the selected office (or all), with today's session merged. */
  const deskRows = useMemo(() => {
    const byEmp = new Map<string, LiveSession>();
    for (const s of sessions) {
      const prev = byEmp.get(s.employee_id);
      // Prefer OPEN session; else latest by check_in
      if (!prev) {
        byEmp.set(s.employee_id, s);
        continue;
      }
      if (s.status === "OPEN" && prev.status !== "OPEN") {
        byEmp.set(s.employee_id, s);
        continue;
      }
      if (
        s.status === prev.status &&
        (s.check_in_at ?? "") > (prev.check_in_at ?? "")
      ) {
        byEmp.set(s.employee_id, s);
      }
    }

    const activeEmployees = employees.filter((e) => {
      const status = (e.employment_status || "active").toLowerCase();
      return !["inactive", "exited", "terminated", "disabled"].includes(status);
    });

    let list: DeskRow[];

    if (activeEmployees.length > 0) {
      const filtered = activeEmployees.filter((e) => {
        const sid = byEmp.get(e.id)?.office_id ?? e.primary_office_id;
        return matchesOffice(sid) || matchesOffice(e.primary_office_id);
      });

      list = filtered.map((e) => {
        const session = byEmp.get(e.id) ?? null;
        const officeId = session?.office_id ?? e.primary_office_id;
        const office = officeId ? officeNameById.get(officeId) : undefined;
        return {
          key: e.id,
          employee_id: e.id,
          employee_name: e.full_name,
          employee_code: e.employee_code,
          employee_email: e.email ?? null,
          office_id: officeId,
          office_name: session?.office_name ?? office?.name ?? null,
          office_code: session?.office_code ?? office?.code ?? null,
          present: session?.status === "OPEN",
          session,
        };
      });

      // Include walk-in / sessions whose employee isn't in the filtered list
      for (const s of sessions) {
        if (list.some((r) => r.employee_id === s.employee_id)) continue;
        if (!matchesOffice(s.office_id)) continue;
        list.push({
          key: s.employee_id,
          employee_id: s.employee_id,
          employee_name: s.employee_name ?? "Employee",
          employee_code: s.employee_code ?? s.employee_id.slice(0, 8),
          employee_email: s.employee_email,
          office_id: s.office_id,
          office_name: s.office_name,
          office_code: s.office_code,
          present: s.status === "OPEN",
          session: s,
        });
      }
    } else {
      list = sessions
        .filter((s) => matchesOffice(s.office_id))
        .map((s) => ({
          key: s.id,
          employee_id: s.employee_id,
          employee_name: s.employee_name ?? "Employee",
          employee_code: s.employee_code ?? s.employee_id.slice(0, 8),
          employee_email: s.employee_email,
          office_id: s.office_id,
          office_name: s.office_name,
          office_code: s.office_code,
          present: s.status === "OPEN",
          session: s,
        }));
    }

    list.sort((a, b) => {
      if (a.present !== b.present) return a.present ? -1 : 1;
      return a.employee_name.localeCompare(b.employee_name);
    });
    return list;
  }, [employees, sessions, officeNameById, matchesOffice]);

  /** Selected by employee id so Absent people (no session) can still open details. */
  const selectedRow =
    deskRows.find((r) => r.employee_id === selectedId) ??
    deskRows.find((r) => r.present) ??
    deskRows[0] ??
    null;
  const selected = selectedRow?.session ?? null;

  const mapOffices = useMemo(() => {
    if (officeFilters.length > 0) {
      return offices.filter((o) => officeFilters.includes(o.id));
    }
    return offices;
  }, [offices, officeFilters]);

  const mapPins = useMemo(() => {
    const pins: MapPin[] = [];
    const seenOffices = new Set<string>();

    for (const o of mapOffices) {
      if (o.lat == null || o.lng == null) continue;
      seenOffices.add(o.id);
      pins.push({
        id: `office-${o.id}`,
        lat: o.lat,
        lng: o.lng,
        kind: "office",
        radiusM: o.geofence_radius_m,
        label: `Branch · ${o.name} (${o.code}) · ${o.geofence_radius_m}m`,
      });
    }

    for (const s of openSessions) {
      if (seenOffices.has(s.office_id)) continue;
      if (!matchesOffice(s.office_id)) continue;
      if (s.office_lat == null || s.office_lng == null) continue;
      seenOffices.add(s.office_id);
      pins.push({
        id: `office-${s.office_id}`,
        lat: s.office_lat,
        lng: s.office_lng,
        kind: "office",
        radiusM: s.office_radius_m,
        label: `Office · ${s.office_name ?? s.office_code ?? "Office"}`,
      });
    }

    for (const s of openSessions) {
      if (!matchesOffice(s.office_id)) continue;
      const lat = s.live_lat ?? s.check_in_lat;
      const lng = s.live_lng ?? s.check_in_lng;
      if (lat == null || lng == null) continue;
      const signal = s.presence_signal ?? "";
      const outsideByDistance =
        s.distance_m != null &&
        s.office_radius_m != null &&
        s.distance_m > s.office_radius_m * 1.15;
      const outside =
        signal === "OUTSIDE" ||
        signal === "GPS_OFF" ||
        outsideByDistance ||
        s.presence_state === "OUTSIDE_SUSPECTED" ||
        s.presence_state === "POSSIBLE_EXIT" ||
        s.presence_state === "LOCATION_UNAVAILABLE";
      const offline = signal === "OFFLINE";
      const signalText =
        signal === "OFFLINE"
          ? "NO INTERNET / APP SILENT"
          : signal === "GPS_OFF"
            ? "GPS OFF"
            : signal === "OUTSIDE"
              ? "OUTSIDE OFFICE"
              : s.presence_state ?? s.status;
      const distLabel =
        s.distance_m != null ? ` · ${Math.round(s.distance_m)}m from office` : "";
      pins.push({
        id: `emp-${s.id}`,
        lat,
        lng,
        kind: "employee",
        outside: outside && !offline,
        offline,
        label: `${s.employee_name ?? "Employee"} · ${signalText}${distLabel}`,
      });
    }
    return pins;
  }, [mapOffices, openSessions, matchesOffice]);

  const employeePinCount = useMemo(
    () => mapPins.filter((p) => p.kind === "employee").length,
    [mapPins],
  );
  const officePinCount = useMemo(
    () => mapPins.filter((p) => p.kind === "office").length,
    [mapPins],
  );

  const filteredOpenSessions = useMemo(
    () => openSessions.filter((s) => matchesOffice(s.office_id)),
    [openSessions, matchesOffice],
  );

  const outsideCount = useMemo(
    () =>
      filteredOpenSessions.filter((s) => s.presence_signal === "OUTSIDE").length,
    [filteredOpenSessions],
  );
  const netOffCount = useMemo(
    () =>
      filteredOpenSessions.filter((s) => s.presence_signal === "OFFLINE").length,
    [filteredOpenSessions],
  );

  const coverageBranch = useMemo(() => {
    if (officeFilters.length === 1) {
      return branchKpis.find((b) => b.office_id === officeFilters[0]) ?? null;
    }
    if (officeFilters.length === 0 && branchKpis.length === 1) {
      return branchKpis[0];
    }
    return null;
  }, [branchKpis, officeFilters]);

  async function load(silent = false) {
    try {
      const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
      setMe(meData);
      // Fetch org-wide when multi-select; client filters. Single → server filter.
      const qs = officeFilter
        ? `?office_id=${encodeURIComponent(officeFilter)}`
        : "";
      const alertQs = officeFilter
        ? `?status=OPEN&office_id=${encodeURIComponent(officeFilter)}`
        : "?status=OPEN";
      const [today, empData, officeData, alertData, branchData] =
        await Promise.all([
          api<LiveSession[]>(`/api/v1/attendance/today${qs}`),
          hasPerm(meData, "employees.view")
            ? api<Employee[]>("/api/v1/employees").catch(() => [])
            : Promise.resolve([] as Employee[]),
          hasPerm(meData, "offices.view")
            ? api<Office[]>("/api/v1/offices").catch(() => [])
            : Promise.resolve([] as Office[]),
          hasPerm(meData, "presence.view")
            ? api<PresenceAlert[]>(`/api/v1/presence/alerts${alertQs}`).catch(
                () => [],
              )
            : Promise.resolve([] as PresenceAlert[]),
          hasPerm(meData, "attendance.view")
            ? api<{ branches: BranchLive[] }>(
                "/api/v1/reports/branches/live",
              ).catch(() => ({ branches: [] as BranchLive[] }))
            : Promise.resolve({ branches: [] as BranchLive[] }),
        ]);
      setSessions(today);
      setEmployees(empData);
      setOffices(officeData);
      const nextAlerts =
        officeFilters.length === 0
          ? alertData
          : alertData.filter((a) => officeFilters.includes(a.office_id));
      if (knownAlertIds.current.size > 0) {
        const newcomers = nextAlerts.filter(
          (a) => !knownAlertIds.current.has(a.id) && isLossAlert(a.alert_code),
        );
        if (newcomers.length > 0) {
          const first = newcomers[0];
          setAlertToast(
            `${alertTitle(first.alert_code)} · ${
              first.employee_name ?? first.employee_id.slice(0, 8)
            }`,
          );
          playAlertChime();
          window.setTimeout(() => setAlertToast(null), 6000);
        }
      }
      for (const a of nextAlerts) knownAlertIds.current.add(a.id);
      setAlerts(nextAlerts);
      setBranchKpis(branchData.branches ?? []);
      if (isOfficeAdminOnly(meData) && officeData.length > 0) {
        setOfficeFilters((prev) => {
          const valid = prev.filter((id) => officeData.some((o) => o.id === id));
          if (valid.length > 0) return valid;
          return [officeData[0].id];
        });
      }
      setMark((f) => ({
        ...f,
        office_id: f.office_id || officeData[0]?.id || "",
        employee_id: f.employee_id || empData[0]?.id || "",
      }));
      setSelectedId((prev) => {
        if (prev && empData.some((e) => e.id === prev)) return prev;
        if (prev && today.some((s) => s.employee_id === prev)) return prev;
        const openEmp = today.find((s) => s.status === "OPEN")?.employee_id;
        return openEmp ?? empData[0]?.id ?? today[0]?.employee_id ?? null;
      });
      setUpdatedAt(new Date());
      setError(null);
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  function applyPresencePatch(patch: PresencePatch) {
    if (patch.type === "presence_removed") {
      const attId = patch.attendance_session_id;
      const pid = patch.presence_session_id;
      setSessions((prev) =>
        prev.map((s) => {
          const match =
            (attId && s.id === attId) ||
            (pid && s.presence_session_id === pid);
          if (!match) return s;
          return {
            ...s,
            presence_monitoring_active: false,
            presence_signal: "UNKNOWN",
            net_status: null,
            gps_status: null,
            presence_session_id: null,
          };
        }),
      );
      setUpdatedAt(new Date());
      return;
    }
    setSessions((prev) => {
      let changed = false;
      const next = prev.map((s) => {
        const match =
          (patch.attendance_session_id && s.id === patch.attendance_session_id) ||
          (patch.presence_session_id &&
            s.presence_session_id === patch.presence_session_id) ||
          (patch.employee_id &&
            s.employee_id === patch.employee_id &&
            s.status === "OPEN");
        if (!match) return s;
        changed = true;
        return {
          ...s,
          presence_session_id:
            patch.presence_session_id ?? s.presence_session_id,
          presence_state: patch.state ?? s.presence_state,
          presence_monitoring_active:
            patch.monitoring_active ?? s.presence_monitoring_active,
          presence_signal: patch.signal ?? s.presence_signal,
          net_status: patch.net ?? s.net_status,
          gps_status: patch.gps ?? s.gps_status,
          live_lat: patch.lat ?? s.live_lat,
          live_lng: patch.lng ?? s.live_lng,
          distance_m: patch.distance_m ?? s.distance_m,
          presence_last_event_at:
            patch.last_event_at ?? s.presence_last_event_at,
          live_event_type: patch.last_event_type ?? s.live_event_type,
          presence_stale_seconds:
            patch.stale_seconds ?? s.presence_stale_seconds,
        };
      });
      return changed ? next : prev;
    });
    setUpdatedAt(new Date());
  }

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(true), 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officeFilters.join("|")]);

  useEffect(() => {
    const pid = selected?.presence_session_id;
    if (!pid || !canPresence) {
      setTrail([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const events = await api<PresenceTrailEvent[]>(
          `/api/v1/presence/sessions/${pid}/events?hours=48&limit=200`,
        );
        if (cancelled) return;
        setTrail(
          events
            .filter((e) => e.lat != null && e.lng != null)
            .map((e) => ({ lat: e.lat as number, lng: e.lng as number })),
        );
      } catch {
        if (!cancelled) setTrail([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected?.presence_session_id, canPresence]);

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();

    async function connectStream() {
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("krtime_access")
          : null;
      if (!token) return;
      const qs = officeFilter
        ? `?office_id=${encodeURIComponent(officeFilter)}`
        : "";
      try {
        const res = await fetch(
          `${publicEnv.apiUrl}/api/v1/attendance/stream${qs}`,
          {
            headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
            signal: abort.signal,
          },
        );
        if (!res.ok || !res.body) {
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";
          for (const chunk of chunks) {
            const lines = chunk.split("\n");
            let eventName = "message";
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length === 0) continue;
            const raw = dataLines.join("\n");
            try {
              const parsed = JSON.parse(raw) as PresencePatch | PresencePatch[];
              if (eventName === "snapshot" && Array.isArray(parsed)) {
                for (const row of parsed) applyPresencePatch(row);
              } else if (!Array.isArray(parsed)) {
                applyPresencePatch(parsed);
              }
            } catch {
              // ignore malformed SSE payloads
            }
          }
        }
      } catch {
        // abort / network — fallback poll keeps desk alive
      }
    }

    void connectStream();
    return () => {
      cancelled = true;
      abort.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officeFilters.join("|")]);

  async function manualCheckout(id: string) {
    const reason = window.prompt("Reason for manual checkout?");
    if (!reason || reason.trim().length < 3) return;
    setBusy(id);
    try {
      await api(`/api/v1/attendance/sessions/${id}/manual-checkout`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setBusy(null);
    }
  }

  async function deleteSession(id: string) {
    if (!canDeleteSession) return;
    const reason = window.prompt(
      "Delete this check-in/out record permanently?\nReason (for audit):",
      "Super Admin test wipe",
    );
    if (reason == null) return;
    const note = reason.trim() || "Super Admin test wipe";
    if (!window.confirm("Permanently delete this attendance session?")) return;
    setBusy(`delete-${id}`);
    setError(null);
    setMsg(null);
    try {
      await api(`/api/v1/attendance/sessions/${id}/delete`, {
        method: "POST",
        body: JSON.stringify({ reason: note }),
      });
      setMsg("Attendance session deleted");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  async function dismissAlert(id: string) {
    setBusy(`alert-${id}`);
    try {
      await api(`/api/v1/presence/alerts/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ status: "DISMISSED", review_note: "Reviewed in live desk" }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dismiss failed");
    } finally {
      setBusy(null);
    }
  }

  async function submitMark(e: React.FormEvent) {
    e.preventDefault();
    if (!canCorrect) return;
    setBusy("mark");
    setError(null);
    setMsg(null);
    try {
      const emp = employees.find((x) => x.id === mark.employee_id);
      const officeId = mark.office_id || emp?.primary_office_id || "";
      if (!mark.employee_id || !officeId) {
        setError("Employee and office are required");
        return;
      }
      const toIso = (local: string) => (local ? new Date(local).toISOString() : null);
      await api("/api/v1/attendance/correct", {
        method: "POST",
        body: JSON.stringify({
          employee_id: mark.employee_id,
          office_id: officeId,
          work_date: mark.work_date,
          check_in_at: toIso(mark.check_in_at),
          check_out_at: toIso(mark.check_out_at),
          reason: mark.reason.trim(),
        }),
      });
      setMsg("Attendance marked / corrected");
      setMark((f) => ({ ...f, check_in_at: "", check_out_at: "", reason: "" }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mark failed");
    } finally {
      setBusy(null);
    }
  }

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return deskRows;
    return deskRows.filter(
      (r) =>
        r.employee_name.toLowerCase().includes(q) ||
        r.employee_code.toLowerCase().includes(q) ||
        (r.employee_email ?? "").toLowerCase().includes(q) ||
        (r.office_name ?? "").toLowerCase().includes(q),
    );
  }, [deskRows, query]);

  const mapFocusId = selected ? `emp-${selected.id}` : null;

  function selectPerson(employeeId: string) {
    setSelectedId(employeeId);
  }

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  return (
    <SoftBusyOverlay busy={Boolean(busy)} label="Updating attendance…">
    <div className="flex min-h-0 flex-col gap-4 lg:gap-5">
      <TopProgressBar active={Boolean(busy)} />
      {/* Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Live tracking
          </h1>
          <p className="mt-0.5 text-sm text-muted">
            Multi-branch desk · Valkey live ·{" "}
            {updatedAt
              ? `updated ${updatedAt.toLocaleTimeString()}`
              : "connecting…"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {officeScoped && offices.length <= 1 ? (
            <span className="rounded-control border border-border bg-surface px-3 py-2 text-sm text-muted">
              {offices[0] ? offices[0].name : "Your branch"}
            </span>
          ) : (
            <div className="flex max-w-full flex-wrap items-center gap-2 text-sm text-muted">
              <span className="shrink-0">Branches</span>
              {!officeScoped ? (
                <button
                  type="button"
                  onClick={() => setOfficeFilters([])}
                  className={`rounded-control border px-2.5 py-1.5 ${
                    officeFilters.length === 0
                      ? "border-primary bg-primary/10 text-ink"
                      : "border-border bg-surface text-muted"
                  }`}
                >
                  All
                </button>
              ) : null}
              {offices.map((o) => {
                const on = officeFilters.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setOfficeFilters((prev) => {
                        if (on) {
                          const next = prev.filter((id) => id !== o.id);
                          if (officeScoped && next.length === 0) return prev;
                          return next;
                        }
                        return [...prev, o.id];
                      });
                    }}
                    className={`rounded-control border px-2.5 py-1.5 ${
                      on
                        ? "border-primary bg-primary/10 text-ink"
                        : "border-border bg-surface text-muted"
                    }`}
                  >
                    {o.code}
                  </button>
                );
              })}
            </div>
          )}
          {canExport ? (
            <>
              <input
                type="date"
                className="rounded-control border border-border bg-surface px-2 py-2 text-sm text-ink"
                value={exportFrom}
                onChange={(e) => setExportFrom(e.target.value)}
              />
              <input
                type="date"
                className="rounded-control border border-border bg-surface px-2 py-2 text-sm text-ink"
                value={exportTo}
                onChange={(e) => setExportTo(e.target.value)}
              />
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void exportAttendanceCsv()}
                className="rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink disabled:opacity-50"
              >
                Export CSV
              </button>
            </>
          ) : null}
        </div>
      </header>

      {error ? (
        <p className="rounded-control border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}
      {alertToast ? (
        <p
          role="status"
          className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-medium text-danger"
        >
          New alert · {alertToast}
        </p>
      ) : null}

      {branchKpis.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {branchKpis
            .filter(
              (b) =>
                officeFilters.length === 0 ||
                officeFilters.includes(b.office_id),
            )
            .map((b) => {
              const active = officeFilters.includes(b.office_id);
              return (
                <button
                  key={b.office_id}
                  type="button"
                  onClick={() => setOfficeFilters([b.office_id])}
                  className={`rounded-card border px-3 py-3 text-left transition ${
                    active
                      ? "border-primary bg-primary/5"
                      : "border-border bg-surface hover:border-primary/40"
                  }`}
                >
                  <p className="font-display text-sm font-semibold text-ink">
                    {b.office_name}{" "}
                    <span className="font-normal text-muted">({b.office_code})</span>
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-5">
                    <MiniKpi label="Expected" value={b.expected} />
                    <MiniKpi label="Present" value={b.present} />
                    <MiniKpi label="Outside" value={b.outside} accent="danger" />
                    <MiniKpi label="Net off" value={b.net_off} accent="warn" />
                    <MiniKpi label="Alerts" value={b.open_alerts} accent="danger" />
                  </div>
                </button>
              );
            })}
        </div>
      ) : null}

      {/* Stats strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Present" value={String(filteredOpenSessions.length)} />
        <Stat
          label="Absent"
          value={String(
            Math.max(0, deskRows.length - filteredOpenSessions.length),
          )}
        />
        <Stat label="Outside" value={String(outsideCount)} />
        <Stat label="Net off" value={String(netOffCount)} />
        <Stat
          label="Pins"
          value={`${officePinCount}·${employeePinCount}`}
          className="col-span-2 sm:col-span-1"
        />
      </div>

      {/* Main: map | roster+detail */}
      <div className="grid min-w-0 gap-4 xl:grid-cols-12 xl:items-start">
        {/* 1:1 live map */}
        <section className="min-w-0 rounded-card border border-border bg-surface p-3 sm:p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-ink sm:text-lg">
              Live map
            </h2>
            <span className="text-[11px] uppercase tracking-wide text-muted">1:1</span>
          </div>
          <PresenceMap
            pins={mapPins}
            trail={trail}
            aspect="square"
            focusId={mapFocusId}
          />
          {trail.length > 0 ? (
            <p className="mt-2 text-[11px] text-muted">
              Presence trail · {trail.length} points (last 48h)
            </p>
          ) : null}
        </section>

        {/* Detail + roster */}
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-7">
          {selectedRow ? (
            <section className="rounded-card border border-border bg-surface p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-semibold text-ink sm:text-lg">
                    {selectedRow.employee_name}
                  </h2>
                  <p className="truncate text-xs text-muted sm:text-sm">
                    {selectedRow.employee_code}
                    {selectedRow.employee_email
                      ? ` · ${selectedRow.employee_email}`
                      : ""}
                  </p>
                </div>
                {presentBadge(selectedRow.present)}
              </div>

              {selected ? (
                <>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {pill(netLabel(selected), netTone(netLabel(selected)))}
                    {pill(gpsLabel(selected), gpsTone(gpsLabel(selected)))}
                    {pill(
                      signalLabel(selected.presence_signal),
                      signalTone(selected.presence_signal),
                    )}
                    {selected.presence_state ? (
                      <span className="rounded-control bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">
                        {selected.presence_state}
                      </span>
                    ) : null}
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                    <Detail label="Office" value={selected.office_name ?? "—"} />
                    <Detail label="Check-in" value={fmtTime(selected.check_in_at)} />
                    <Detail label="Check-out" value={fmtTime(selected.check_out_at)} />
                    <Detail
                      label="Duration"
                      value={fmtMinutes(selected.duration_minutes)}
                    />
                    <Detail
                      label="Late"
                      value={
                        (selected.late_minutes ?? 0) > 0
                          ? `${selected.late_minutes}m`
                          : "On time"
                      }
                    />
                    <Detail
                      label="Distance"
                      value={
                        selected.distance_m != null
                          ? `${Math.round(selected.distance_m)} m` +
                            (selected.office_radius_m != null
                              ? ` / ${Math.round(selected.office_radius_m)}m`
                              : "")
                          : "—"
                      }
                    />
                    <Detail
                      label="Heartbeat"
                      value={
                        selected.presence_stale_seconds != null
                          ? `${selected.presence_stale_seconds}s`
                          : "—"
                      }
                    />
                    <Detail
                      label="Live GPS"
                      value={coords(selected.live_lat, selected.live_lng)}
                    />
                    <Detail
                      label="Check-in GPS"
                      value={coords(selected.check_in_lat, selected.check_in_lng)}
                    />
                  </dl>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {selected.status === "OPEN" && canManualCheckout ? (
                      <button
                        type="button"
                        disabled={busy === selected.id}
                        onClick={() => void manualCheckout(selected.id)}
                        className="rounded-control border border-border px-3 py-1.5 text-sm text-ink disabled:opacity-50"
                      >
                        Manual checkout
                      </button>
                    ) : null}
                    {canDeleteSession ? (
                      <button
                        type="button"
                        disabled={busy === `delete-${selected.id}`}
                        onClick={() => void deleteSession(selected.id)}
                        className="rounded-control border border-danger/40 px-3 py-1.5 text-sm text-danger disabled:opacity-50"
                      >
                        Delete record
                      </button>
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-3 text-sm text-muted">
                    No check-in today — not on the live map until they punch in.
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                    <Detail label="Office" value={selectedRow.office_name ?? "—"} />
                    <Detail label="Check-in" value="—" />
                    <Detail label="Check-out" value="—" />
                    <Detail label="Net" value="—" />
                    <Detail label="GPS" value="—" />
                    <Detail label="Signal" value="—" />
                  </dl>
                </>
              )}
            </section>
          ) : (
            <section className="rounded-card border border-dashed border-border bg-surface px-4 py-8 text-center text-sm text-muted">
              Select a person to inspect details.
            </section>
          )}

          {coverageBranch ? (
            <section className="rounded-card border border-border bg-surface p-3 sm:p-4">
              <h2 className="font-display text-base font-semibold text-ink">
                Shift coverage · {coverageBranch.office_name}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Expected {coverageBranch.expected} · Present {coverageBranch.present}{" "}
                · Missing {coverageBranch.missing}
              </p>
              {coverageBranch.coverage.length === 0 ? (
                <p className="mt-2 text-sm text-muted">No one scheduled on shift now.</p>
              ) : (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm no-scrollbar">
                  {coverageBranch.coverage.map((c) => (
                    <li
                      key={c.employee_id}
                      className="flex items-center justify-between gap-2 rounded-control px-2 py-1.5 hover:bg-surface-2"
                    >
                      <button
                        type="button"
                        className="min-w-0 truncate text-left text-ink"
                        onClick={() => setSelectedId(c.employee_id)}
                      >
                        {c.full_name}{" "}
                        <span className="text-muted">({c.employee_code})</span>
                      </button>
                      <span
                        className={`shrink-0 text-xs font-semibold uppercase ${
                          c.status === "present"
                            ? "text-success"
                            : c.status === "missing"
                              ? "text-danger"
                              : "text-warning"
                        }`}
                      >
                        {c.status.replace("_", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {canPresence && alerts.length > 0 ? (
            <section className="rounded-card border border-border bg-surface p-3 sm:p-4">
              <h2 className="font-display text-base font-semibold text-ink">
                Alerts{" "}
                <span className="text-sm font-normal text-muted">({alerts.length})</span>
              </h2>
              <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto no-scrollbar">
                {alerts.map((a) => {
                  const loss = isLossAlert(a.alert_code);
                  return (
                    <li
                      key={a.id}
                      className={`flex items-start justify-between gap-3 rounded-control px-2 py-2 text-sm ${
                        loss ? "bg-danger/10" : "bg-surface-2"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className={`truncate font-medium ${loss ? "text-danger" : "text-ink"}`}>
                          {alertTitle(a.alert_code)} ·{" "}
                          {a.employee_name ?? a.employee_id.slice(0, 8)}
                        </p>
                        <p className="line-clamp-2 text-xs text-muted">{a.message}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy === `alert-${a.id}`}
                        className="shrink-0 rounded-control border border-border px-2.5 py-1 text-xs font-medium text-ink disabled:opacity-50"
                        onClick={() => void dismissAlert(a.id)}
                      >
                        Dismiss
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="rounded-card border border-border bg-surface p-3 sm:p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-display text-base font-semibold text-ink sm:text-lg">
                People{" "}
                <span className="text-sm font-normal text-muted">
                  ({filteredRows.length})
                </span>
              </h2>
              <input
                type="search"
                placeholder="Search name, code, email…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-sm text-ink sm:max-w-xs"
              />
            </div>

            {/* Mobile / tablet cards */}
            <ul className="mt-3 space-y-2 lg:hidden">
              {filteredRows.length === 0 ? (
                <li className="py-6 text-center text-sm text-muted">No people match.</li>
              ) : (
                filteredRows.map((r) => {
                  const active = r.employee_id === selectedRow?.employee_id;
                  return (
                    <li key={r.key}>
                      <button
                        type="button"
                        onClick={() => selectPerson(r.employee_id)}
                        className={`flex w-full flex-col gap-2 rounded-control border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? "border-primary/40 bg-primary/5"
                            : "border-border bg-surface-2/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{r.employee_name}</p>
                            <p className="truncate text-xs text-muted">
                              {r.employee_code}
                              {r.office_name ? ` · ${r.office_name}` : ""}
                            </p>
                          </div>
                          {presentBadge(r.present)}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {pill(netLabel(r.session), netTone(netLabel(r.session)))}
                          {pill(gpsLabel(r.session), gpsTone(gpsLabel(r.session)))}
                          {pill(
                            signalLabel(r.session?.presence_signal),
                            signalTone(r.session?.presence_signal),
                          )}
                          <span className="text-xs text-muted">
                            {fmtTime(r.session?.check_in_at)}
                          </span>
                        </div>
                        {r.session?.status === "OPEN" && canManualCheckout ? (
                          <span
                            role="button"
                            tabIndex={0}
                            className="self-start text-xs font-medium text-danger"
                            onClick={(e) => {
                              e.stopPropagation();
                              void manualCheckout(r.session!.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.stopPropagation();
                                void manualCheckout(r.session!.id);
                              }
                            }}
                          >
                            Manual out
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>

            {/* Desktop table */}
            <div className="mt-3 hidden lg:block">
              <DataTable
                rows={filteredRows}
                rowKey={(r) => r.key}
                empty="No people match."
                columns={[
                  {
                    key: "employee",
                    header: "Employee",
                    cell: (r) => (
                      <button
                        type="button"
                        onClick={() => selectPerson(r.employee_id)}
                        className="text-left"
                      >
                        <span
                          className={`font-medium ${
                            r.employee_id === selectedRow?.employee_id
                              ? "text-primary"
                              : "text-ink"
                          }`}
                        >
                          {r.employee_name}
                        </span>
                        <span className="block text-xs text-muted">{r.employee_code}</span>
                      </button>
                    ),
                  },
                  {
                    key: "office",
                    header: "Office",
                    cell: (r) => (
                      <span className="text-sm">{r.office_name ?? "—"}</span>
                    ),
                  },
                  {
                    key: "present",
                    header: "Present",
                    cell: (r) => presentBadge(r.present),
                  },
                  {
                    key: "net",
                    header: "Net",
                    cell: (r) => pill(netLabel(r.session), netTone(netLabel(r.session))),
                  },
                  {
                    key: "gps",
                    header: "GPS",
                    cell: (r) => pill(gpsLabel(r.session), gpsTone(gpsLabel(r.session))),
                  },
                  {
                    key: "signal",
                    header: "Signal",
                    cell: (r) =>
                      pill(
                        signalLabel(r.session?.presence_signal),
                        signalTone(r.session?.presence_signal),
                      ),
                  },
                  {
                    key: "in",
                    header: "In",
                    cell: (r) => (
                      <span className="whitespace-nowrap text-sm">
                        {fmtTime(r.session?.check_in_at)}
                      </span>
                    ),
                  },
                  {
                    key: "dist",
                    header: "Dist",
                    cell: (r) =>
                      r.session?.distance_m != null
                        ? `${Math.round(r.session.distance_m)}m`
                        : "—",
                  },
                  {
                    key: "actions",
                    header: "",
                    className: "text-right",
                    cell: (r) => (
                      <div className="flex justify-end gap-2">
                        {r.session?.status === "OPEN" && canManualCheckout ? (
                          <button
                            type="button"
                            disabled={busy === r.session.id}
                            onClick={() => void manualCheckout(r.session!.id)}
                            className="text-xs text-danger disabled:opacity-50"
                          >
                            Out
                          </button>
                        ) : null}
                        {r.session && canDeleteSession ? (
                          <button
                            type="button"
                            disabled={busy === `delete-${r.session.id}`}
                            onClick={() => void deleteSession(r.session!.id)}
                            className="text-xs text-danger disabled:opacity-50"
                          >
                            Del
                          </button>
                        ) : null}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          </section>
        </div>
      </div>

      {canCorrect ? (
        <details className="rounded-card border border-border bg-surface open:pb-4">
          <summary className="cursor-pointer list-none px-4 py-3 font-display text-base font-semibold text-ink marker:content-none sm:px-5">
            Mark / correct attendance
            <span className="ml-2 text-xs font-normal text-muted">
              missed punches · LOW assurance
            </span>
          </summary>
          <form
            onSubmit={submitMark}
            className="grid gap-3 border-t border-border px-4 pt-4 sm:grid-cols-2 sm:px-5"
          >
            <label className="block text-sm">
              <span className="text-muted">Employee</span>
              <select
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={mark.employee_id}
                onChange={(e) => {
                  const emp = employees.find((x) => x.id === e.target.value);
                  setMark((f) => ({
                    ...f,
                    employee_id: e.target.value,
                    office_id: emp?.primary_office_id || f.office_id,
                  }));
                }}
                required
              >
                <option value="">Select…</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-muted">Office</span>
              <select
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={mark.office_id}
                onChange={(e) => setMark((f) => ({ ...f, office_id: e.target.value }))}
                required
              >
                <option value="">Select…</option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-muted">Work date</span>
              <input
                type="date"
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={mark.work_date}
                onChange={(e) => setMark((f) => ({ ...f, work_date: e.target.value }))}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Reason</span>
              <input
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={mark.reason}
                onChange={(e) => setMark((f) => ({ ...f, reason: e.target.value }))}
                minLength={3}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Check-in</span>
              <input
                type="datetime-local"
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={mark.check_in_at}
                onChange={(e) => setMark((f) => ({ ...f, check_in_at: e.target.value }))}
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Check-out</span>
              <input
                type="datetime-local"
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={mark.check_out_at}
                onChange={(e) => setMark((f) => ({ ...f, check_out_at: e.target.value }))}
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy === "mark"}
                className="rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                <BusyLabel
                  busy={busy === "mark"}
                  idle="Save mark / correct"
                  busyText="Saving…"
                />
              </button>
            </div>
          </form>
        </details>
      ) : null}

      {closedSessions.length > 0 ? (
        <p className="text-xs text-muted">
          {closedSessions.length} closed session{closedSessions.length === 1 ? "" : "s"}{" "}
          today in the roster.
        </p>
      ) : null}
    </div>
    </SoftBusyOverlay>
  );
}

function Stat({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-card border border-border bg-surface px-3 py-2.5 sm:px-4 sm:py-3 ${className}`}
    >
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted sm:text-xs">
        {label}
      </p>
      <p className="mt-0.5 font-display text-xl font-semibold text-ink sm:text-2xl">
        {value}
      </p>
    </div>
  );
}

function MiniKpi({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: "danger" | "warn";
}) {
  const tone =
    accent === "danger"
      ? "text-danger"
      : accent === "warn"
        ? "text-warning"
        : "text-ink";
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`font-display text-lg font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-border bg-surface-2/60 px-3 py-2">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink break-all">{value}</dd>
    </div>
  );
}
