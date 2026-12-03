"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";

type LeaveReq = {
  id: string;
  employee_id: string;
  from_date: string;
  to_date: string;
  days: string;
  status: string;
};
type RegReq = {
  id: string;
  employee_id: string;
  work_date: string;
  status: string;
  reason: string;
};
type Shift = { id: string; name: string; start_time: string; end_time: string };

export default function HrPage() {
  const [leaves, setLeaves] = useState<LeaveReq[]>([]);
  const [regs, setRegs] = useState<RegReq[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const errors: string[] = [];
    try {
      const [l, r, s] = await Promise.all([
        api<LeaveReq[]>("/api/v1/leave/requests?status_filter=PENDING")
          .catch(() => api<LeaveReq[]>("/api/v1/leave/requests"))
          .catch((e) => {
            errors.push(e instanceof Error ? e.message : "Leave failed");
            return [] as LeaveReq[];
          }),
        api<RegReq[]>("/api/v1/regularizations?status_filter=PENDING")
          .catch(() => api<RegReq[]>("/api/v1/regularizations"))
          .catch((e) => {
            errors.push(e instanceof Error ? e.message : "Regularization failed");
            return [] as RegReq[];
          }),
        api<Shift[]>("/api/v1/shifts").catch((e) => {
          errors.push(e instanceof Error ? e.message : "Shifts failed");
          return [] as Shift[];
        }),
      ]);
      setLeaves(l.filter((x) => x.status === "PENDING"));
      setRegs(r.filter((x) => x.status === "PENDING"));
      setShifts(s);
      setError(errors.length ? errors.join(" · ") : null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function decideLeave(id: string, approve: boolean) {
    setBusyId(id);
    setMsg(null);
    try {
      await api(`/api/v1/leave/requests/${id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
        body: JSON.stringify({
          note: approve ? "Approved in admin" : "Rejected in admin",
        }),
      });
      setMsg(approve ? "Leave approved" : "Leave rejected");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Leave decision failed");
    } finally {
      setBusyId(null);
    }
  }

  async function decideReg(id: string, approve: boolean) {
    setBusyId(id);
    setMsg(null);
    try {
      await api(`/api/v1/regularizations/${id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
        body: JSON.stringify({
          note: approve ? "Approved in admin" : "Rejected in admin",
        }),
      });
      setMsg(approve ? "Regularization approved" : "Regularization rejected");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Regularization decision failed");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <PageSkeleton variant="split" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">HR desk</h1>
        <p className="text-sm text-muted">Leave · regularization · shifts</p>
      </div>

      {error ? <p className="text-danger">{error}</p> : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-surface p-4 sm:p-6">
          <h2 className="font-display text-lg font-semibold text-ink">
            Pending leave ({leaves.length})
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            {leaves.length === 0 ? (
              <li className="text-muted">No pending leave.</li>
            ) : (
              leaves.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span className="text-muted">
                    {l.from_date} → {l.to_date} · {l.days}d
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      disabled={busyId === l.id}
                      className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                      onClick={() => void decideLeave(l.id, true)}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === l.id}
                      className="rounded-control border border-danger/40 px-2 py-1 text-danger disabled:opacity-50"
                      onClick={() => void decideLeave(l.id, false)}
                    >
                      Reject
                    </button>
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="rounded-card border border-border bg-surface p-4 sm:p-6">
          <h2 className="font-display text-lg font-semibold text-ink">
            Pending regularization ({regs.length})
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            {regs.length === 0 ? (
              <li className="text-muted">No pending regularizations.</li>
            ) : (
              regs.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2">
                  <span className="text-muted">
                    {r.work_date} · {r.reason.slice(0, 40)}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                      onClick={() => void decideReg(r.id, true)}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      className="rounded-control border border-danger/40 px-2 py-1 text-danger disabled:opacity-50"
                      onClick={() => void decideReg(r.id, false)}
                    >
                      Reject
                    </button>
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

      <section className="rounded-card border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-ink">
            Shifts ({shifts.length})
          </h2>
          <Link
            href={`/dashboard/shifts`}
            className="text-sm font-medium text-primary hover:underline"
          >
            Manage shifts →
          </Link>
        </div>
        <p className="mt-1 text-xs text-muted">
          Assigned per person; check-in/out uses shift hours with 10-minute grace.
        </p>
        <ul className="mt-3 space-y-1 text-sm text-muted">
          {shifts.length === 0 ? (
            <li>No shifts configured.</li>
          ) : (
            shifts.map((s) => (
              <li key={s.id}>
                {s.name} · {s.start_time}–{s.end_time}
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
