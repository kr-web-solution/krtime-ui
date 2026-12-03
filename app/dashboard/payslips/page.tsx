"use client";

import { useEffect, useState } from "react";

import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";

type Run = { id: string; run_no: number; status: string; dry_run: boolean };
type Payslip = {
  id: string;
  payslip_no: string;
  employee_id: string;
  current_version: number;
  period_label?: string;
  net?: string;
};
type BulkJob = {
  job_id: string;
  status: string;
  total: number;
  done: number;
  failed: number;
  percent: number;
};

export default function PayslipsPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [slips, setSlips] = useState<Payslip[]>([]);
  const [runId, setRunId] = useState("");
  const [job, setJob] = useState<BulkJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const [r, p] = await Promise.all([
        api<Run[]>("/api/v1/payroll/runs"),
        api<Payslip[]>("/api/v1/payslips"),
      ]);
      setRuns(r.filter((x) => !x.dry_run && (x.status === "FINALIZED" || x.status === "PAID")));
      setSlips(p);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function bulkGenerate() {
    if (!runId) return;
    const result = await api<BulkJob>("/api/v1/payslips/bulk", {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ run_id: runId, locale: "en" }),
    });
    setJob(result);
    await load();
  }

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Payslips</h1>
        <p className="text-sm text-muted">Bulk generate · download · reissue from finalized runs</p>
      </div>

      {error ? <p className="mb-4 text-danger">{error}</p> : null}

      <section className="mb-8 rounded-card border border-border bg-surface p-6">
        <p className="mb-3 text-sm font-medium text-ink">Bulk generate</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-muted">
            Finalized run
            <select
              className="mt-1 block rounded-control border border-border bg-bg px-3 py-2 text-ink"
              value={runId}
              onChange={(e) => setRunId(e.target.value)}
            >
              <option value="">Select…</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  Run #{r.run_no} · {r.status}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="rounded-control bg-primary px-4 py-2 text-sm text-white"
            onClick={() => void bulkGenerate()}
          >
            Generate all
          </button>
        </div>
        {job ? (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>
                {job.status}: {job.done}/{job.total} (failed {job.failed})
              </span>
              <span>{job.percent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-border">
              <div className="h-full bg-primary transition-all" style={{ width: `${job.percent}%` }} />
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <p className="mb-3 text-sm font-medium text-ink">Recent payslips</p>
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {slips.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-ink">{s.payslip_no}</p>
                <p className="text-muted">
                  {s.period_label ?? "—"} · net {s.net ?? "—"} · v{s.current_version}
                </p>
              </div>
              <button
                type="button"
                className="text-primary"
                onClick={() => {
                  void (async () => {
                    const { publicEnv } = await import("@/lib/env");
                    const token = localStorage.getItem("krtime_access");
                    const res = await fetch(
                      `${publicEnv.apiUrl}/api/v1/payslips/${s.id}/download`,
                      {
                        credentials: "include",
                        headers: token ? { Authorization: `Bearer ${token}` } : {},
                      },
                    );
                    if (!res.ok) throw new Error("Download failed");
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${s.payslip_no}.pdf`;
                    a.click();
                    URL.revokeObjectURL(url);
                  })().catch((e) => setError(e instanceof Error ? e.message : "Download failed"));
                }}
              >
                Download
              </button>
            </li>
          ))}
          {slips.length === 0 ? <li className="px-4 py-6 text-muted">No payslips yet</li> : null}
        </ul>
      </section>
    </div>
  );
}
