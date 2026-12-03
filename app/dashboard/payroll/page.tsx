"use client";

import { useEffect, useState } from "react";

import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { publicEnv } from "@/lib/env";

type Period = { id: string; year: number; month: number; status: string; locked: boolean };
type Run = {
  id: string;
  period_id: string;
  run_no: number;
  status: string;
  dry_run: boolean;
  totals: { gross?: string; net?: string; employees?: number };
};

async function downloadCsv(path: string, filename: string) {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("krtime_access") : null;
  const res = await fetch(`${publicEnv.apiUrl}${path}`, {
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText || "Download failed");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function PayrollPage() {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [p, r] = await Promise.all([
        api<Period[]>("/api/v1/payroll/periods"),
        api<Run[]>("/api/v1/payroll/runs"),
      ]);
      setPeriods(p);
      setRuns(r);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createPeriod() {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/v1/payroll/periods", {
        method: "POST",
        body: JSON.stringify({ year, month }),
      });
      setMsg("Period created");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create period failed");
    } finally {
      setBusy(false);
    }
  }

  async function createAndCalc(periodId: string, dryRun: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      const run = await api<Run>("/api/v1/payroll/runs", {
        method: "POST",
        body: JSON.stringify({ period_id: periodId, dry_run: dryRun }),
      });
      await api(`/api/v1/payroll/runs/${run.id}/calculate`, { method: "POST" });
      setMsg(dryRun ? "Dry-run calculated" : "Live run calculated");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Calculate failed");
    } finally {
      setBusy(false);
    }
  }

  async function transition(runId: string, action: string) {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/v1/payroll/runs/${runId}/${action}`, {
        method: "POST",
        body: JSON.stringify({ note: `${action} from admin` }),
      });
      setMsg(`Run ${action} ok`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : `${action} failed`);
    } finally {
      setBusy(false);
    }
  }

  async function bankExport(runId: string) {
    setBusy(true);
    setMsg(null);
    try {
      await downloadCsv(
        `/api/v1/payroll/runs/${runId}/bank-export`,
        `bank_export_${runId}.csv`,
      );
      setMsg("Bank export downloaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bank export failed");
    } finally {
      setBusy(false);
    }
  }

  async function registerExport(runId: string) {
    setBusy(true);
    setMsg(null);
    try {
      await downloadCsv(
        `/api/v1/reports/payroll-register?run_id=${runId}`,
        `payroll_register_${runId}.csv`,
      );
      setMsg("Payroll register downloaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Register export failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Payroll</h1>
        <p className="text-sm text-muted">
          Periods · calculate · review · finalize · bank export
        </p>
      </div>

      {error ? <p className="mb-4 text-danger">{error}</p> : null}
      {msg ? <p className="mb-4 text-sm text-success">{msg}</p> : null}

      <form
        className="mb-8 flex flex-wrap items-end gap-3 rounded-card border border-border bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void createPeriod();
        }}
      >
        <label className="text-sm text-muted">
          Year
          <input
            className="mt-1 block rounded-control border border-border bg-bg px-3 py-2 text-ink"
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          />
        </label>
        <label className="text-sm text-muted">
          Month
          <input
            className="mt-1 block rounded-control border border-border bg-bg px-3 py-2 text-ink"
            type="number"
            min={1}
            max={12}
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-control bg-primary px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          Create period
        </button>
      </form>

      <section className="mb-6 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold text-ink">Periods ({periods.length})</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {periods.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted">
                {p.year}-{String(p.month).padStart(2, "0")} · {p.status}
                {p.locked ? " · LOCKED" : ""}
              </span>
              <span className="flex flex-wrap gap-1">
                <button
                  type="button"
                  disabled={busy || p.locked}
                  className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                  onClick={() => void createAndCalc(p.id, true)}
                >
                  Dry-run calc
                </button>
                <button
                  type="button"
                  disabled={busy || p.locked}
                  className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                  onClick={() => void createAndCalc(p.id, false)}
                >
                  Live calc
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold text-ink">Runs ({runs.length})</h2>
        <ul className="mt-3 space-y-3 text-sm">
          {runs.map((r) => (
            <li
              key={r.id}
              className="flex flex-col gap-2 border-b border-border pb-3 last:border-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="text-muted">
                #{r.run_no} · {r.status}
                {r.dry_run ? " · dry" : ""} · net {r.totals?.net ?? "—"} · emp{" "}
                {r.totals?.employees ?? "—"}
              </span>
              <span className="flex flex-wrap gap-1">
                {r.status === "DRAFT" || r.status === "CALCULATED" ? (
                  <button
                    type="button"
                    disabled={busy || r.dry_run}
                    className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                    onClick={() => void transition(r.id, "submit_review")}
                  >
                    Submit review
                  </button>
                ) : null}
                {r.status === "UNDER_REVIEW" ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                      onClick={() => void transition(r.id, "approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-control border border-danger/40 px-2 py-1 text-danger disabled:opacity-50"
                      onClick={() => void transition(r.id, "reject")}
                    >
                      Reject
                    </button>
                  </>
                ) : null}
                {r.status === "APPROVED" ? (
                  <button
                    type="button"
                    disabled={busy || r.dry_run}
                    className="rounded-control bg-primary px-2 py-1 text-white disabled:opacity-50"
                    onClick={() => void transition(r.id, "finalize")}
                  >
                    Finalize
                  </button>
                ) : null}
                {r.status === "FINALIZED" || r.status === "PAID" ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                      onClick={() => void bankExport(r.id)}
                    >
                      Bank export
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                      onClick={() => void registerExport(r.id)}
                    >
                      Register CSV
                    </button>
                    {r.status === "FINALIZED" ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded-control border border-border px-2 py-1 text-ink disabled:opacity-50"
                        onClick={() => void transition(r.id, "mark_paid")}
                      >
                        Mark paid
                      </button>
                    ) : null}
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
