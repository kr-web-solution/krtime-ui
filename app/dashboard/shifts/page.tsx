"use client";

import { useEffect, useState } from "react";

import { DataTable } from "@/components/data-table";
import { Modal } from "@/components/modal";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { type Me, hasPerm, normalizeMe } from "@/lib/auth";

type Shift = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  grace_minutes: number;
  is_overnight: boolean;
  weekly_off: number[];
  is_active: boolean;
};

type ShiftForm = {
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: string;
  grace_minutes: string;
  is_overnight: boolean;
  is_active: boolean;
};

const emptyForm = (): ShiftForm => ({
  name: "",
  start_time: "09:00",
  end_time: "18:00",
  break_minutes: "60",
  grace_minutes: "10",
  is_overnight: false,
  is_active: true,
});

export default function ShiftsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Shift | null>(null);
  const [form, setForm] = useState<ShiftForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = hasPerm(me, "shifts.manage");

  async function load() {
    try {
      const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
      setMe(meData);
      setShifts(await api<Shift[]>("/api/v1/shifts"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load shifts");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setMsg(null);
    setDialogOpen(true);
  }

  function openEdit(s: Shift) {
    setEditing(s);
    setForm({
      name: s.name,
      start_time: s.start_time.slice(0, 5),
      end_time: s.end_time.slice(0, 5),
      break_minutes: String(s.break_minutes),
      grace_minutes: String(s.grace_minutes ?? 10),
      is_overnight: s.is_overnight,
      is_active: s.is_active,
    });
    setFormError(null);
    setMsg(null);
    setDialogOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setFormError(null);
    const grace = Number(form.grace_minutes);
    if (!Number.isFinite(grace) || grace < 0) {
      setFormError("Grace minutes must be 0 or more");
      return;
    }
    setBusy(true);
    try {
      const body = {
        name: form.name.trim(),
        start_time: form.start_time,
        end_time: form.end_time,
        break_minutes: Number(form.break_minutes) || 60,
        grace_minutes: grace,
        is_overnight: form.is_overnight,
        weekly_off: [5, 6],
        is_active: form.is_active,
      };
      if (editing) {
        await api(`/api/v1/shifts/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        setMsg("Shift updated");
      } else {
        await api("/api/v1/shifts", {
          method: "POST",
          body: JSON.stringify(body),
        });
        setMsg("Shift created");
      }
      setDialogOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <PageSkeleton variant="table" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Shifts</h1>
          <p className="text-sm text-muted">
            Define work windows. Check-in/out uses each person&apos;s shift with a
            default 10-minute grace.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white"
          >
            Add shift
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}

      <section className="rounded-card border border-border bg-surface p-5">
        <DataTable
          rows={shifts}
          rowKey={(s) => s.id}
          empty="No shifts yet — create General 09:00–18:00."
          columns={[
            {
              key: "name",
              header: "Name",
              cell: (s) => <span className="font-medium">{s.name}</span>,
            },
            {
              key: "hours",
              header: "Hours",
              cell: (s) => (
                <span className="text-muted">
                  {s.start_time}–{s.end_time}
                  {s.is_overnight ? " (overnight)" : ""}
                </span>
              ),
            },
            {
              key: "grace",
              header: "Grace",
              cell: (s) => `${s.grace_minutes} min`,
            },
            {
              key: "break",
              header: "Break",
              cell: (s) => `${s.break_minutes} min`,
            },
            {
              key: "status",
              header: "Status",
              cell: (s) => (s.is_active ? "active" : "inactive"),
            },
            {
              key: "actions",
              header: "Actions",
              className: "text-right",
              cell: (s) =>
                canManage ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEdit(s)}
                    className="rounded-control border border-border px-3 py-1.5 text-sm text-ink disabled:opacity-60"
                  >
                    Edit
                  </button>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      </section>

      <Modal
        open={dialogOpen}
        title={editing ? "Edit shift" : "Add shift"}
        description="Grace is the relaxation before/after start and end (default 10 minutes)."
        onClose={() => {
          if (!busy) setDialogOpen(false);
        }}
      >
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm sm:col-span-2">
            <span className="text-muted">Name</span>
            <input
              className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Start</span>
            <input
              type="time"
              className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
              value={form.start_time}
              onChange={(e) => setForm((f) => ({ ...f, start_time: e.target.value }))}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-muted">End</span>
            <input
              type="time"
              className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
              value={form.end_time}
              onChange={(e) => setForm((f) => ({ ...f, end_time: e.target.value }))}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Grace (minutes)</span>
            <input
              type="number"
              min={0}
              max={120}
              className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
              value={form.grace_minutes}
              onChange={(e) =>
                setForm((f) => ({ ...f, grace_minutes: e.target.value }))
              }
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Break (minutes)</span>
            <input
              type="number"
              min={0}
              className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
              value={form.break_minutes}
              onChange={(e) =>
                setForm((f) => ({ ...f, break_minutes: e.target.value }))
              }
            />
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={form.is_overnight}
              onChange={(e) =>
                setForm((f) => ({ ...f, is_overnight: e.target.checked }))
              }
            />
            <span className="text-muted">Overnight shift</span>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) =>
                setForm((f) => ({ ...f, is_active: e.target.checked }))
              }
            />
            <span className="text-muted">Active</span>
          </label>
          {formError ? (
            <p className="sm:col-span-2 text-sm text-danger">{formError}</p>
          ) : null}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDialogOpen(false)}
              className="rounded-control border border-border px-4 py-2 text-sm text-ink disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busy ? "Saving…" : editing ? "Save" : "Create"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
