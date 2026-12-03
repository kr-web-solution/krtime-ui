"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BusyLabel, SoftBusyOverlay, TopProgressBar } from "@/components/busy";
import { LocationMapPicker } from "@/components/location-map-picker";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { type Me, hasPerm, isOfficeManagerRoleName, normalizeMe } from "@/lib/auth";
import { extractMapsCoords, isMapsShortLink } from "@/lib/maps-url";

type OfficePolicy = {
  monitoring_enabled?: boolean;
  presence_exit_minutes?: number;
  require_face?: boolean;
  auto_approve_devices?: boolean;
};

type Office = {
  id: string;
  name: string;
  code: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  geofence_radius_m: number;
  max_gps_accuracy_m: number;
  timezone: string;
  status: string;
  policy?: OfficePolicy;
};

type Assignment = {
  id: string;
  user_full_name: string;
  user_email: string;
  role_name: string;
  scope_office_id: string | null;
};

const emptyForm = {
  name: "",
  code: "",
  address: "",
  lat: "",
  lng: "",
  geofence_radius_m: "100",
  max_gps_accuracy_m: "50",
  timezone: "Asia/Kolkata",
  monitoring_enabled: false,
  presence_exit_minutes: "15",
  require_face: false,
  auto_approve_devices: false,
};

export default function OfficesPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [admins, setAdmins] = useState<Assignment[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mapsLink, setMapsLink] = useState("");
  const [resolvingLink, setResolvingLink] = useState(false);
  /** Inline confirm — window.confirm freezes Cursor/embedded browser previews. */
  const [confirmDelete, setConfirmDelete] = useState(false);

  const canManage = hasPerm(me, "offices.manage");
  const canPublishConsent = hasPerm(me, "settings.manage");
  const canViewConsent = hasPerm(me, "consent.view");

  type ConsentNotice = {
    id: string;
    consent_type: string;
    version: string;
    title: string;
    body: string;
    is_current: boolean;
  };

  const [notices, setNotices] = useState<ConsentNotice[]>([]);
  const [consentForm, setConsentForm] = useState({
    consent_type: "monitoring",
    version: "",
    title: "Optional presence monitoring consent",
    body: "KRTime may collect periodic location while you are checked in, only when this office enables monitoring. Location is used for live staffing visibility and is retained for a limited time. This is not automatic misconduct.",
  });

  async function load() {
    try {
      const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
      setMe(meData);
      const [list, rows, noticeRows] = await Promise.all([
        api<Office[]>("/api/v1/offices"),
        hasPerm(meData, "role_assignments.manage")
          ? api<Assignment[]>("/api/v1/role-assignments").catch(() => [])
          : Promise.resolve([] as Assignment[]),
        hasPerm(meData, "consent.view")
          ? api<ConsentNotice[]>("/api/v1/consent/notices").catch(() => [])
          : Promise.resolve([] as ConsentNotice[]),
      ]);
      setOffices(list);
      setAdmins(rows.filter((r) => isOfficeManagerRoleName(r.role_name)));
      setNotices(noticeRows);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load offices");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only
  }, []);

  function fillFromOffice(o: Office) {
    setEditingId(o.id);
    setSelectedId(o.id);
    setConfirmDelete(false);
    const p = o.policy ?? {};
    setForm({
      name: o.name,
      code: o.code,
      address: o.address ?? "",
      lat: o.lat != null ? String(o.lat) : "",
      lng: o.lng != null ? String(o.lng) : "",
      geofence_radius_m: String(o.geofence_radius_m),
      max_gps_accuracy_m: String(o.max_gps_accuracy_m),
      timezone: o.timezone || "Asia/Kolkata",
      monitoring_enabled: Boolean(p.monitoring_enabled),
      presence_exit_minutes: String(p.presence_exit_minutes ?? 15),
      require_face: Boolean(p.require_face),
      auto_approve_devices: Boolean(p.auto_approve_devices),
    });
    setMapsLink("");
    setMsg(null);
  }

  function startCreate() {
    setEditingId(null);
    setSelectedId(null);
    setConfirmDelete(false);
    setForm(emptyForm);
    setMapsLink("");
    setMsg(null);
  }

  function useBrowserLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation is not available in this browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          lat: pos.coords.latitude.toFixed(7),
          lng: pos.coords.longitude.toFixed(7),
        }));
        setMsg("Location filled from this device — save to apply");
      },
      (err) => setError(err.message || "Could not read location"),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function applyMapsLink() {
    const url = mapsLink.trim();
    if (!url) {
      setError("Paste a Google Maps link first");
      return;
    }
    setResolvingLink(true);
    setError(null);
    setMsg(null);
    try {
      // Prefer local parse — works for full google.com/maps URLs with @lat,lng
      const local = extractMapsCoords(url);
      if (local) {
        setForm((f) => ({
          ...f,
          lat: local.lat.toFixed(7),
          lng: local.lng.toFixed(7),
          address: f.address.trim() || local.place_name || f.address,
        }));
        setMsg(
          local.place_name
            ? `Pinned from Maps: ${local.place_name}`
            : "Pinned location from Maps link",
        );
        return;
      }

      if (isMapsShortLink(url)) {
        setError(
          "Short links (maps.app.goo.gl) can’t be expanded on this network. Open the link in your browser, copy the full google.com/maps URL from the address bar, and paste that.",
        );
        return;
      }

      const data = await api<{
        lat: number;
        lng: number;
        place_name: string | null;
      }>("/api/v1/geo/resolve-maps-url", {
        method: "POST",
        body: JSON.stringify({ url }),
      });
      setForm((f) => ({
        ...f,
        lat: data.lat.toFixed(7),
        lng: data.lng.toFixed(7),
        address: f.address.trim() || data.place_name || f.address,
      }));
      setMsg(
        data.place_name
          ? `Pinned from Maps: ${data.place_name}`
          : "Pinned location from Maps link",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that Maps link");
    } finally {
      setResolvingLink(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    const lat = form.lat.trim() ? Number(form.lat) : null;
    const lng = form.lng.trim() ? Number(form.lng) : null;
    if (lat == null || lng == null || Number.isNaN(lat) || Number.isNaN(lng)) {
      setError("Active offices need lat and lng (use browser location or enter manually)");
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    const body = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      address: form.address.trim() || null,
      lat,
      lng,
      geofence_radius_m: Number(form.geofence_radius_m) || 100,
      max_gps_accuracy_m: Number(form.max_gps_accuracy_m) || 50,
      timezone: form.timezone.trim() || "Asia/Kolkata",
      status: "active",
      policy: {
        monitoring_enabled: form.monitoring_enabled,
        presence_exit_minutes: Math.max(
          1,
          Math.min(120, Number(form.presence_exit_minutes) || 15),
        ),
        require_face: form.require_face,
        auto_approve_devices: form.auto_approve_devices,
      },
    };
    try {
      if (editingId) {
        await api(`/api/v1/offices/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        setMsg("Office updated");
      } else {
        const created = await api<Office>("/api/v1/offices", {
          method: "POST",
          body: JSON.stringify(body),
        });
        setEditingId(created.id);
        setSelectedId(created.id);
        setMsg("Office created — next: assign Office Manager on People, then open KRTime Kiosk QR");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function removeOffice() {
    if (!canManage || !editingId || busy) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await api(`/api/v1/offices/${editingId}`, { method: "DELETE" });
      setMsg("Office deleted");
      setConfirmDelete(false);
      startCreate();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  const selectedAdmins = admins.filter((a) => a.scope_office_id === selectedId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">
          Branches / Offices
        </h1>
        <p className="mt-1 text-sm text-muted">
          Each office is a branch for live monitoring. Create → set GPS → invite Office
          Manager (People) → add employees →{" "}
          <Link href={`/dashboard/kiosks`} className="text-primary">
            show office QR
          </Link>
          .
        </p>
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}

      {loading ? <PageSkeleton variant="split" /> : null}

      {!loading ? (
      <SoftBusyOverlay
        busy={busy}
        label={confirmDelete ? "Deleting office…" : "Saving office…"}
      >
      <TopProgressBar active={busy} />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-card border border-border bg-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink">All offices</h2>
            {canManage ? (
              <button
                type="button"
                onClick={startCreate}
                className="text-sm text-primary"
              >
                + New office
              </button>
            ) : null}
          </div>
          {offices.length === 0 ? (
            <p className="text-sm text-muted">No offices yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {offices.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => fillFromOffice(o)}
                    className={`flex w-full items-start justify-between gap-3 py-3 text-left text-sm ${
                      selectedId === o.id ? "text-primary" : "text-ink"
                    }`}
                  >
                    <span>
                      <span className="font-medium">{o.name}</span>
                      <span className="text-muted"> · {o.code}</span>
                      <br />
                      <span className="text-xs text-muted">
                        {o.lat != null && o.lng != null
                          ? `${o.lat.toFixed(5)}, ${o.lng.toFixed(5)} · ${o.geofence_radius_m}m`
                          : "No GPS set"}
                      </span>
                    </span>
                    <span className="text-xs uppercase text-muted">{o.status}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selectedId ? (
            <div className="mt-4 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-ink">Office Managers</h3>
              {selectedAdmins.length === 0 ? (
                <p className="mt-1 text-xs text-muted">
                  None assigned. Use People → Users to assign the Office Manager role.
                </p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {selectedAdmins.map((a) => (
                    <li key={a.id} className="text-ink">
                      {a.user_full_name}{" "}
                      <span className="text-muted">({a.user_email})</span>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                href={`/dashboard/kiosks`}
                className="mt-3 inline-block text-sm text-primary"
              >
                Open office QR →
              </Link>
            </div>
          ) : null}
        </section>

        <section className="rounded-card border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">
              {canManage
                ? editingId
                  ? "Edit office / GPS"
                  : "Create office"
                : "Office details"}
            </h2>
            {canManage && editingId && !confirmDelete ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setConfirmDelete(true);
                }}
                className="text-sm text-danger disabled:opacity-60"
              >
                Delete
              </button>
            ) : null}
          </div>
          {canManage && editingId && confirmDelete ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-control border border-danger/30 bg-danger/5 px-3 py-2 text-sm">
              <span className="text-ink">
                Delete{" "}
                <span className="font-medium">
                  {offices.find((o) => o.id === editingId)?.name ?? "this office"}
                </span>
                ?
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
                className="rounded-control border border-border px-2.5 py-1 text-ink disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void removeOffice()}
                className="rounded-control bg-danger px-2.5 py-1 font-medium text-white disabled:opacity-60"
              >
                <BusyLabel busy={busy} idle="Confirm delete" busyText="Deleting…" />
              </button>
            </div>
          ) : null}
          {!canManage && !editingId ? (
            <p className="mt-2 text-sm text-muted">Select an office to view details.</p>
          ) : (
            <form onSubmit={save} className="mt-4 space-y-3">
              <Field
                label="Name"
                value={form.name}
                onChange={(v) => setForm((f) => ({ ...f, name: v }))}
                disabled={!canManage}
                required
              />
              <Field
                label="Code"
                value={form.code}
                onChange={(v) => setForm((f) => ({ ...f, code: v.toUpperCase() }))}
                disabled={!canManage || Boolean(editingId)}
                required
              />
              <Field
                label="Address"
                value={form.address}
                onChange={(v) => setForm((f) => ({ ...f, address: v }))}
                disabled={!canManage}
              />

              {canManage ? (
                <div className="space-y-2">
                  <label className="block text-sm text-muted">
                    Paste Google Maps link
                    <input
                      type="url"
                      value={mapsLink}
                      onChange={(e) => setMapsLink(e.target.value)}
                      placeholder="https://www.google.com/maps/place/…/@13.08,80.27,…"
                      className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary"
                    />
                  </label>
                  <p className="text-xs text-muted">
                    Prefer the full address-bar URL (with @lat,lng). Short maps.app.goo.gl
                    links often fail on this network.
                  </p>
                  <button
                    type="button"
                    onClick={() => void applyMapsLink()}
                    disabled={resolvingLink || !mapsLink.trim()}
                    className="rounded-control border border-border px-3 py-2 text-sm text-ink hover:border-primary disabled:opacity-60"
                  >
                    {resolvingLink ? "Reading link…" : "Use this Maps link"}
                  </button>
                </div>
              ) : null}

              <div className="space-y-2">
                <p className="text-sm text-muted">Location on map</p>
                <LocationMapPicker
                  lat={form.lat}
                  lng={form.lng}
                  radiusM={form.geofence_radius_m}
                  disabled={!canManage}
                  onChange={(la, ln) =>
                    setForm((f) => ({
                      ...f,
                      lat: la.toFixed(7),
                      lng: ln.toFixed(7),
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Latitude"
                  value={form.lat}
                  onChange={(v) => setForm((f) => ({ ...f, lat: v }))}
                  disabled={!canManage}
                  required
                />
                <Field
                  label="Longitude"
                  value={form.lng}
                  onChange={(v) => setForm((f) => ({ ...f, lng: v }))}
                  disabled={!canManage}
                  required
                />
              </div>
              {canManage ? (
                <button
                  type="button"
                  onClick={useBrowserLocation}
                  className="rounded-control border border-border px-3 py-2 text-sm text-ink hover:border-primary"
                >
                  Use browser location
                </button>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Geofence radius (m)"
                  value={form.geofence_radius_m}
                  onChange={(v) => setForm((f) => ({ ...f, geofence_radius_m: v }))}
                  disabled={!canManage}
                />
                <Field
                  label="Max GPS accuracy (m)"
                  value={form.max_gps_accuracy_m}
                  onChange={(v) => setForm((f) => ({ ...f, max_gps_accuracy_m: v }))}
                  disabled={!canManage}
                />
              </div>
              <Field
                label="Timezone"
                value={form.timezone}
                onChange={(v) => setForm((f) => ({ ...f, timezone: v }))}
                disabled={!canManage}
              />

              <fieldset className="space-y-2 rounded-control border border-border p-3">
                <legend className="px-1 text-sm font-medium text-ink">
                  Branch / office monitoring policy
                </legend>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={form.monitoring_enabled}
                    disabled={!canManage}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, monitoring_enabled: e.target.checked }))
                    }
                  />
                  Enable presence monitoring (after employee consent)
                </label>
                <label className="block text-sm text-muted">
                  Exit → outside minutes
                  <input
                    type="number"
                    min={1}
                    max={120}
                    disabled={!canManage}
                    value={form.presence_exit_minutes}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, presence_exit_minutes: e.target.value }))
                    }
                    className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink disabled:opacity-70"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={form.require_face}
                    disabled={!canManage}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, require_face: e.target.checked }))
                    }
                  />
                  Require face at punch
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={form.auto_approve_devices}
                    disabled={!canManage}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, auto_approve_devices: e.target.checked }))
                    }
                  />
                  Auto-approve trusted devices
                </label>
              </fieldset>

              {canManage ? (
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  <BusyLabel
                    busy={busy}
                    idle={editingId ? "Save changes" : "Create office"}
                    busyText="Saving…"
                  />
                </button>
              ) : null}
            </form>
          )}
        </section>
      </div>

      {canViewConsent || canPublishConsent ? (
        <section className="rounded-card border border-border bg-surface p-5">
          <h2 className="font-display text-lg font-semibold text-ink">
            Consent notices
          </h2>
          <p className="mt-1 text-sm text-muted">
            Publish privacy / monitoring notices employees must accept before presence
            heartbeats start.
          </p>
          {notices.length > 0 ? (
            <ul className="mt-3 space-y-2 text-sm">
              {notices.slice(0, 8).map((n) => (
                <li
                  key={n.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 rounded-control bg-surface-2 px-3 py-2"
                >
                  <span className="font-medium text-ink">
                    {n.consent_type} · v{n.version}
                    {n.is_current ? (
                      <span className="ml-2 text-xs text-success">current</span>
                    ) : null}
                  </span>
                  <span className="truncate text-muted">{n.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">No notices published yet.</p>
          )}
          {canPublishConsent ? (
            <form
              className="mt-4 space-y-3 border-t border-border pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                void (async () => {
                  setBusy(true);
                  setError(null);
                  setMsg(null);
                  try {
                    await api("/api/v1/consent/notices", {
                      method: "POST",
                      body: JSON.stringify({
                        ...consentForm,
                        version: consentForm.version.trim(),
                        title: consentForm.title.trim(),
                        body: consentForm.body.trim(),
                        make_current: true,
                      }),
                    });
                    setMsg("Consent notice published");
                    setConsentForm((f) => ({ ...f, version: "" }));
                    await load();
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : "Publish failed",
                    );
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm text-muted">
                  Type
                  <select
                    className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
                    value={consentForm.consent_type}
                    onChange={(e) =>
                      setConsentForm((f) => ({
                        ...f,
                        consent_type: e.target.value,
                      }))
                    }
                  >
                    <option value="monitoring">monitoring</option>
                    <option value="privacy">privacy</option>
                  </select>
                </label>
                <label className="block text-sm text-muted">
                  Version
                  <input
                    required
                    className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
                    placeholder="e.g. 2026-12-03"
                    value={consentForm.version}
                    onChange={(e) =>
                      setConsentForm((f) => ({ ...f, version: e.target.value }))
                    }
                  />
                </label>
              </div>
              <label className="block text-sm text-muted">
                Title
                <input
                  required
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
                  value={consentForm.title}
                  onChange={(e) =>
                    setConsentForm((f) => ({ ...f, title: e.target.value }))
                  }
                />
              </label>
              <label className="block text-sm text-muted">
                Body
                <textarea
                  required
                  rows={4}
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
                  value={consentForm.body}
                  onChange={(e) =>
                    setConsentForm((f) => ({ ...f, body: e.target.value }))
                  }
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                <BusyLabel busy={busy} idle="Publish notice" busyText="Publishing…" />
              </button>
            </form>
          ) : null}
        </section>
      ) : null}
      </SoftBusyOverlay>
      ) : null}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="text-muted">{label}</span>
      <input
        className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink disabled:opacity-70"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        required={required}
      />
    </label>
  );
}
