"use client";

import { useEffect, useState } from "react";

import { SoftBusyOverlay, TopProgressBar } from "@/components/busy";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { type Me, hasPerm, normalizeMe } from "@/lib/auth";

type ChangeRequest = {
  id: string;
  user_id: string;
  channel: string;
  status: string;
  old_label: string | null;
  new_label: string | null;
  new_user_agent: string | null;
  new_ip: string | null;
  user_email?: string | null;
  user_name?: string | null;
};

type TrustedDevice = {
  id: string;
  channel: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  label: string | null;
  user_agent: string | null;
  last_ip: string | null;
  last_seen_at: string | null;
  status: string;
};

export default function DevicesPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [trusted, setTrusted] = useState<TrustedDevice[]>([]);
  const [rows, setRows] = useState<ChangeRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);

  const canApprove = hasPerm(me, "devices.approve");
  const canView = hasPerm(me, "devices.view");
  const canRevoke = hasPerm(me, "devices.revoke");

  async function load(silent = false) {
    try {
      const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
      setMe(meData);
      const allowed =
        meData.is_super_admin ||
        hasPerm(meData, "devices.approve") ||
        hasPerm(meData, "devices.view") ||
        hasPerm(meData, "devices.revoke");
      if (!allowed) {
        setError("You do not have access to trusted devices.");
        setTrusted([]);
        setRows([]);
        return;
      }
      const [t, pending] = await Promise.all([
        meData.is_super_admin || hasPerm(meData, "devices.view")
          ? api<TrustedDevice[]>("/api/v1/trusted-devices").catch(() => [])
          : Promise.resolve([]),
        meData.is_super_admin || hasPerm(meData, "devices.approve")
          ? api<ChangeRequest[]>("/api/v1/trusted-devices/change-requests").catch(
              () => [],
            )
          : Promise.resolve([]),
      ]);
      setTrusted(t);
      setRows(pending);
      setError(null);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(true), 7000);
    return () => clearInterval(t);
  }, []);

  async function review(id: string, approve: boolean) {
    if (!canApprove && !me?.is_super_admin) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await api(`/api/v1/trusted-devices/change-requests/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ approve }),
      });
      setMsg(approve ? "Device change approved" : "Device change rejected");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Review failed");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(d: TrustedDevice) {
    if (!canRevoke && !me?.is_super_admin) return;
    if (!window.confirm(`Revoke trusted ${d.channel} device “${d.label ?? d.id}”?`))
      return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await api(`/api/v1/trusted-devices/${d.id}?channel=${d.channel}`, {
        method: "DELETE",
      });
      setMsg("Device revoked");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revoke failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  if (!me || (!canView && !canApprove && !canRevoke && !me.is_super_admin)) {
    return (
      <p className="text-sm text-danger">You do not have access to Trusted devices.</p>
    );
  }

  return (
    <SoftBusyOverlay busy={busy} label="Updating devices…">
    <div className="space-y-6">
      <TopProgressBar active={busy} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Trusted devices</h1>
          <p className="mt-1 text-sm text-muted">
            Approve employee phones for the demo. Auto-refreshes every 7s
            {lastRefresh ? ` · last ${lastRefresh}` : ""}.
          </p>
        </div>
        {rows.length > 0 ? (
          <span className="rounded-control bg-warning/15 px-3 py-1.5 text-sm font-semibold text-warning">
            {rows.length} pending approval
          </span>
        ) : null}
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}

      <section
        className={`rounded-card border p-5 ${
          rows.length > 0
            ? "border-warning bg-warning/5"
            : "border-border bg-surface"
        }`}
      >
        <h2 className="font-display text-lg font-semibold text-ink">
          Pending change requests
        </h2>
        {rows.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No pending requests.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-ink">
                    {r.user_name ?? "Employee"} · {r.user_email ?? r.user_id.slice(0, 8)}
                  </p>
                  <p className="text-xs text-muted">
                    {r.channel} · {r.new_label ?? "New device"}
                    {r.old_label ? ` (was ${r.old_label})` : " · first bind"}
                  </p>
                  <p className="text-xs text-muted">
                    {r.new_user_agent ? `${r.new_user_agent.slice(0, 80)}` : "—"}
                    {r.new_ip ? ` · IP ${r.new_ip}` : ""}
                  </p>
                </div>
                {canApprove || me.is_super_admin ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void review(r.id, true)}
                      className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void review(r.id, false)}
                      className="rounded-control border border-border px-3 py-2 text-sm text-danger disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-card border border-border bg-surface p-5">
        <h2 className="font-display text-lg font-semibold text-ink">Trusted now</h2>
        {trusted.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No trusted devices.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {trusted.map((d) => (
              <li
                key={`${d.channel}-${d.id}`}
                className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-ink">
                    {d.channel} · {d.label ?? "Device"}
                  </p>
                  <p className="text-xs text-muted">
                    {d.user_name ?? "—"} · {d.user_email ?? "—"}
                  </p>
                  <p className="text-xs text-muted">
                    {d.last_ip ? `IP ${d.last_ip}` : "—"}
                    {d.last_seen_at ? ` · seen ${d.last_seen_at.slice(0, 19)}` : ""}
                  </p>
                </div>
                {canRevoke || me.is_super_admin ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void revoke(d)}
                    className="text-sm font-medium text-danger"
                  >
                    Revoke
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    </SoftBusyOverlay>
  );
}
