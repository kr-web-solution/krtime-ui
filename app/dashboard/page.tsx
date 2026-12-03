"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { BrandMark } from "@/components/brand-mark";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import {
  type Me,
  hasPerm,
  isOfficeAdminOnly,
  normalizeMe,
} from "@/lib/auth";

type Org = { id: string; name: string; code: string };
type Office = { id: string; name: string; code: string };
type Employee = { id: string; employee_code: string; full_name: string };
type Role = { id: string; name: string; is_super_admin: boolean };
type Session = {
  id: string;
  employee_id: string;
  office_id: string;
  check_in_at: string | null;
  check_in_assurance: string | null;
  status: string;
};
type LeaveReq = { id: string; status: string };
type RegReq = { id: string; status: string };
type DeviceReq = { id: string };
type PresenceAlert = { id: string; alert_code: string };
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
};

export default function DashboardPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [org, setOrg] = useState<Org | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [live, setLive] = useState<Session[]>([]);
  const [pendingLeave, setPendingLeave] = useState(0);
  const [pendingReg, setPendingReg] = useState(0);
  const [pendingDevices, setPendingDevices] = useState(0);
  const [openPresenceAlerts, setOpenPresenceAlerts] = useState(0);
  const [branchKpis, setBranchKpis] = useState<BranchLive[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load(silent = false) {
      try {
        const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
        setMe(meData);

        const [
          orgData,
          officeData,
          empData,
          roleData,
          liveData,
          leaveData,
          regData,
          deviceData,
          alertData,
          branchData,
        ] = await Promise.all([
          hasPerm(meData, "org.view")
            ? api<Org>("/api/v1/organizations/me").catch(() => null)
            : Promise.resolve(null),
          hasPerm(meData, "offices.view")
            ? api<Office[]>("/api/v1/offices").catch(() => [])
            : Promise.resolve([]),
          hasPerm(meData, "employees.view")
            ? api<Employee[]>("/api/v1/employees").catch(() => [])
            : Promise.resolve([]),
          hasPerm(meData, "roles.view")
            ? api<Role[]>("/api/v1/roles").catch(() => [])
            : Promise.resolve([]),
          hasPerm(meData, "attendance.view")
            ? api<Session[]>("/api/v1/attendance/live").catch(() => [])
            : Promise.resolve([]),
          hasPerm(meData, "leave.approve")
            ? api<LeaveReq[]>("/api/v1/leave/requests?status_filter=PENDING").catch(
                () => api<LeaveReq[]>("/api/v1/leave/requests").catch(() => []),
              )
            : Promise.resolve([]),
          hasPerm(meData, "regularization.approve")
            ? api<RegReq[]>("/api/v1/regularizations").catch(() => [])
            : Promise.resolve([]),
          meData.is_super_admin || hasPerm(meData, "devices.approve")
            ? api<DeviceReq[]>("/api/v1/trusted-devices/change-requests").catch(() => [])
            : Promise.resolve([]),
          hasPerm(meData, "presence.view")
            ? api<PresenceAlert[]>("/api/v1/presence/alerts?status=OPEN").catch(() => [])
            : Promise.resolve([]),
          hasPerm(meData, "attendance.view")
            ? api<{ branches: BranchLive[] }>("/api/v1/reports/branches/live?include_coverage=false").catch(
                () => ({ branches: [] as BranchLive[] }),
              )
            : Promise.resolve({ branches: [] as BranchLive[] }),
        ]);
        if (orgData) setOrg(orgData);
        setOffices(officeData);
        setEmployees(empData);
        setRoles(roleData);
        setLive(liveData);
        setBranchKpis(branchData.branches ?? []);
        setPendingLeave(leaveData.filter((x) => x.status === "PENDING").length);
        setPendingReg(regData.filter((x) => x.status === "PENDING").length);
        setPendingDevices(deviceData.length);
        setOpenPresenceAlerts(alertData.length);
      } catch (e) {
        if (!silent) setError(e instanceof Error ? e.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    }
    void load();
    const t = setInterval(() => void load(true), 10000);
    return () => clearInterval(t);
  }, []);

  const officeScoped = isOfficeAdminOnly(me);
  const empName = useMemo(() => {
    const map = new Map(employees.map((e) => [e.id, e.full_name]));
    return (id: string) => map.get(id) ?? `${id.slice(0, 8)}…`;
  }, [employees]);
  const officeName = useMemo(() => {
    const map = new Map(offices.map((o) => [o.id, o.name]));
    return (id: string) => map.get(id) ?? `${id.slice(0, 8)}…`;
  }, [offices]);

  if (error) {
    return <p className="text-danger">{error}</p>;
  }

  if (loading) {
    return <PageSkeleton variant="dashboard" />;
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="flex flex-col gap-4 bg-[linear-gradient(135deg,#ffffff_0%,#f4f4f5_55%,#fff8e8_100%)] px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6">
          <div className="space-y-2">
            <BrandMark size={44} />
            <h1 className="font-display text-xl font-semibold text-ink sm:text-2xl">
              {officeScoped ? "Office dashboard" : "Organization dashboard"}
            </h1>
            <p className="text-sm text-muted break-words">
              {me ? `${me.full_name} · ${me.email}` : "—"}
              {org ? ` · ${org.name}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <QuickLink href={`/dashboard/offices`} label="Offices" />
            <QuickLink href={`/dashboard/people`} label="People" />
            <QuickLink href={`/dashboard/roles`} label="Roles" />
            <QuickLink href={`/dashboard/kiosks`} label="Kiosks" />
          </div>
        </div>
      </section>

      {(pendingDevices > 0 || openPresenceAlerts > 0) && (
        <section className="flex flex-wrap gap-3 rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          {pendingDevices > 0 ? (
            <Link
              href={`/dashboard/devices`}
              className="font-semibold text-ink underline-offset-2 hover:underline"
            >
              {pendingDevices} pending device approval{pendingDevices === 1 ? "" : "s"}
            </Link>
          ) : null}
          {openPresenceAlerts > 0 ? (
            <Link
              href={`/dashboard/attendance`}
              className="font-semibold text-danger underline-offset-2 hover:underline"
            >
              {openPresenceAlerts} open presence alert
              {openPresenceAlerts === 1 ? "" : "s"}
            </Link>
          ) : null}
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Live now"
          value={String(live.length)}
          hint="Open sessions"
          accent="primary"
          href={`/dashboard/attendance`}
        />
        <KpiCard
          title="Device approvals"
          value={String(pendingDevices)}
          hint="Trusted phone requests"
          accent="warning"
          href={`/dashboard/devices`}
        />
        <KpiCard
          title="Presence alerts"
          value={String(openPresenceAlerts)}
          hint="Outside · GPS off · missed ping"
          accent="warning"
          href={`/dashboard/attendance`}
        />
        <KpiCard
          title={officeScoped ? "Your branches" : "Branches"}
          value={String(offices.length)}
          hint={
            officeScoped
              ? "Assigned scope"
              : `${employees.length} employees`
          }
          accent="muted"
          href={`/dashboard/offices`}
        />
      </section>

      {branchKpis.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">
              Branch live comparison
            </h2>
            <Link
              href={`/dashboard/attendance`}
              className="text-sm font-medium text-primary"
            >
              Live desk
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {branchKpis.map((b) => (
              <Link
                key={b.office_id}
                href={`/dashboard/attendance`}
                className="rounded-control border border-border px-3 py-3 hover:border-primary/50"
              >
                <p className="font-medium text-ink">
                  {b.office_name}{" "}
                  <span className="text-muted">({b.office_code})</span>
                </p>
                <p className="mt-1 text-xs text-muted">
                  Present {b.present}/{b.expected} · Outside {b.outside} · Alerts{" "}
                  {b.open_alerts}
                  {b.missing > 0 ? ` · Missing ${b.missing}` : ""}
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-surface p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">Live attendance</h2>
            <Link
              href={`/dashboard/attendance`}
              className="text-sm font-medium text-primary"
            >
              View all
            </Link>
          </div>
          {live.length === 0 ? (
            <p className="text-sm text-muted">No open sessions right now.</p>
          ) : (
            <ul className="divide-y divide-border">
              {live.slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{empName(s.employee_id)}</p>
                    <p className="truncate text-xs text-muted">{officeName(s.office_id)}</p>
                  </div>
                  <div className="shrink-0 text-right text-muted">
                    <p className="font-medium text-ink">{s.check_in_assurance ?? "—"}</p>
                    <p className="text-xs">
                      {s.check_in_at
                        ? new Date(s.check_in_at).toLocaleTimeString()
                        : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-card border border-border bg-surface p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">
              {officeScoped ? "KRTime Kiosk" : "Organization snapshot"}
            </h2>
            {officeScoped || hasPerm(me, "kiosks.manage") ? (
              <Link
                href={`/dashboard/kiosks`}
                className="text-sm font-medium text-primary"
              >
                Open office QR
              </Link>
            ) : null}
          </div>
          {officeScoped || hasPerm(me, "kiosks.manage") ? (
            <p className="text-sm text-muted">
              Pick an office on KRTime Kiosk to show the live check-in QR (rotates every
              10s).
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <MiniStat label="Offices" value={offices.length} />
              <MiniStat label="Employees" value={employees.length} />
              <MiniStat label="Roles" value={roles.length} />
            </div>
          )}
        </section>
      </div>

      {!officeScoped && offices.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">Offices</h2>
            <Link href={`/dashboard/offices`} className="text-sm font-medium text-primary">
              Manage
            </Link>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {offices.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/dashboard/offices`}
                  className="block rounded-control border border-border bg-surface-2 px-3 py-3 text-sm text-ink transition hover:border-primary"
                >
                  <span className="font-medium">{o.name}</span>
                  <span className="mt-0.5 block text-xs text-muted">{o.code}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="rounded-control border border-border bg-surface px-3 py-2 text-sm font-medium text-ink transition hover:border-primary hover:text-primary"
    >
      {label}
    </Link>
  );
}

function KpiCard({
  title,
  value,
  hint,
  href,
  accent,
}: {
  title: string;
  value: string;
  hint: string;
  href?: string;
  accent: "primary" | "accent" | "warning" | "muted";
}) {
  const bar =
    accent === "primary"
      ? "bg-primary"
      : accent === "accent"
        ? "bg-accent"
        : accent === "warning"
          ? "bg-warning"
          : "bg-border";

  const inner = (
    <>
      <div className={`mb-3 h-1 w-10 rounded-full ${bar}`} />
      <p className="text-sm text-muted">{title}</p>
      <p className="mt-2 font-display text-3xl font-semibold text-ink">{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="rounded-card border border-border bg-surface p-5 transition hover:border-primary"
      >
        {inner}
      </Link>
    );
  }
  return (
    <div className="rounded-card border border-border bg-surface p-5">{inner}</div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-2xl font-semibold text-ink">{value}</p>
    </div>
  );
}
