"use client";

import { useEffect, useMemo, useState } from "react";

import { BusyLabel, SoftBusyOverlay, TopProgressBar } from "@/components/busy";
import { DataTable } from "@/components/data-table";
import { Modal } from "@/components/modal";
import { PasswordInput } from "@/components/password-input";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import {
  type Me,
  canAssignRoleName,
  displayRoleName,
  hasPerm,
  isOfficeManagerRoleName,
  isWorkerRoleName,
  normalizeMe,
} from "@/lib/auth";
import { PASSWORD_HINT, validatePasswordStrength } from "@/lib/password";

type Office = { id: string; name: string; code: string };
type Role = {
  id: string;
  name: string;
  is_super_admin: boolean;
  is_active?: boolean;
};
type Employee = {
  id: string;
  employee_code: string;
  full_name: string;
  email: string | null;
  primary_office_id: string | null;
  shift_id: string | null;
  employment_status: string;
  user_id: string | null;
};
type Shift = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  is_active: boolean;
};
type UserRow = {
  id: string;
  email: string;
  full_name: string;
  status: string;
  must_change_password: boolean;
  roles: {
    assignment_id: string;
    role_id: string;
    role_name: string;
    scope_type: string;
    scope_office_id: string | null;
  }[];
};

type PersonRow = {
  key: string;
  user: UserRow | null;
  employee: Employee | null;
  full_name: string;
  email: string;
  status: string;
  roleLabel: string;
  officeId: string | null;
  isSuperAdmin: boolean;
};

type PersonForm = {
  full_name: string;
  email: string;
  password: string;
  role_id: string;
  office_id: string;
  shift_id: string;
  status: string;
};

type DialogState =
  | { mode: "closed" }
  | { mode: "create" }
  | { mode: "edit-user"; user: UserRow }
  | { mode: "edit-employee"; employee: Employee };

const emptyForm = (): PersonForm => ({
  full_name: "",
  email: "",
  password: "",
  role_id: "",
  office_id: "",
  shift_id: "",
  status: "active",
});

function normalizeStatus(value: string) {
  return value.trim().toLowerCase();
}

function isActiveStatus(status: string) {
  const s = normalizeStatus(status);
  return s === "active" || s === "employed";
}

export default function PeoplePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<DialogState>({ mode: "closed" });
  const [form, setForm] = useState<PersonForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const canUsers = hasPerm(me, "users.manage");
  const canAssign = hasPerm(me, "role_assignments.manage");
  const canEmpCreate = hasPerm(me, "employees.create");
  const canEmpView = hasPerm(me, "employees.view");
  const canEmpUpdate = hasPerm(me, "employees.update");
  const canEmpOffboard = hasPerm(me, "employees.offboard");
  const canAdd = canUsers || canEmpCreate;

  const assignableRoles = useMemo(
    () =>
      roles.filter(
        (r) =>
          r.is_active !== false &&
          !r.is_super_admin &&
          canAssignRoleName(me, r.name),
      ),
    [roles, me],
  );

  const selectedRole = assignableRoles.find((r) => r.id === form.role_id) ?? null;
  const selectedIsWorker = selectedRole ? isWorkerRoleName(selectedRole.name) : false;
  const selectedIsManager = selectedRole
    ? isOfficeManagerRoleName(selectedRole.name)
    : false;

  const canCreate = selectedIsWorker
    ? canEmpCreate
    : canUsers && canAssign && Boolean(selectedRole);

  const officeName = useMemo(() => {
    const map = new Map(offices.map((o) => [o.id, `${o.name} (${o.code})`]));
    return (id: string | null) => (id ? map.get(id) ?? id.slice(0, 8) : "—");
  }, [offices]);

  const shiftName = useMemo(() => {
    const map = new Map(
      shifts.map((s) => [s.id, `${s.name} (${s.start_time}–${s.end_time})`]),
    );
    return (id: string | null | undefined) =>
      id ? map.get(id) ?? id.slice(0, 8) : "—";
  }, [shifts]);

  const people = useMemo(() => {
    const byUserId = new Map<string, PersonRow>();
    const linkedEmployeeIds = new Set<string>();

    for (const u of users) {
      const isSuperAdmin = u.roles.some((r) => r.role_name === "Super Admin");
      const roleLabel = u.roles.length
        ? [...new Set(u.roles.map((r) => displayRoleName(r.role_name)))].join(", ")
        : "—";
      const officeId =
        u.roles.find((r) => r.scope_office_id)?.scope_office_id ?? null;
      byUserId.set(u.id, {
        key: `user:${u.id}`,
        user: u,
        employee: null,
        full_name: u.full_name,
        email: u.email,
        status: u.status,
        roleLabel,
        officeId,
        isSuperAdmin,
      });
    }

    for (const emp of employees) {
      const linked = emp.user_id ? byUserId.get(emp.user_id) : undefined;
      if (linked) {
        linkedEmployeeIds.add(emp.id);
        byUserId.set(emp.user_id!, {
          ...linked,
          key: `user:${emp.user_id}`,
          employee: emp,
          officeId: emp.primary_office_id ?? linked.officeId,
          roleLabel:
            !linked.roleLabel || linked.roleLabel === "—"
              ? "Worker"
              : linked.roleLabel,
        });
      }
    }

    const rows: PersonRow[] = [...byUserId.values()];

    for (const emp of employees) {
      if (linkedEmployeeIds.has(emp.id)) continue;
      if (emp.user_id && byUserId.has(emp.user_id)) continue;
      rows.push({
        key: `employee:${emp.id}`,
        user: null,
        employee: emp,
        full_name: emp.full_name,
        email: emp.email ?? "",
        status: emp.employment_status,
        roleLabel: "Worker",
        officeId: emp.primary_office_id,
        isSuperAdmin: false,
      });
    }

    return rows.sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [users, employees]);

  const selectedPeople = useMemo(
    () => people.filter((p) => selectedKeys.has(p.key)),
    [people, selectedKeys],
  );

  const dialogOpen = dialog.mode !== "closed";
  const isCreate = dialog.mode === "create";
  const isEditUser = dialog.mode === "edit-user";
  const isEditEmployee = dialog.mode === "edit-employee";
  /** Shift applies to every person with an office assignment (Worker + Office Manager). */
  const needsShift =
    (isCreate && Boolean(selectedRole)) || isEditEmployee;

  async function load() {
    try {
      const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
      setMe(meData);
      const officeData = hasPerm(meData, "offices.view")
        ? await api<Office[]>("/api/v1/offices")
        : [];
      setOffices(officeData);

      let roleData: Role[] = [];
      // Office Managers creating Workers need the Worker role even without roles.view.
      if (
        hasPerm(meData, "roles.view") ||
        meData.is_super_admin ||
        hasPerm(meData, "employees.create") ||
        hasPerm(meData, "role_assignments.manage")
      ) {
        try {
          roleData = await api<Role[]>("/api/v1/roles");
          setRoles(roleData);
        } catch {
          // Fallback synthetic Worker so create-employee still works.
          if (hasPerm(meData, "employees.create")) {
            setRoles([
              {
                id: "__worker__",
                name: "Worker",
                is_super_admin: false,
                is_active: true,
              },
            ]);
          }
        }
      }

      if (hasPerm(meData, "users.manage")) {
        setUsers(await api<UserRow[]>("/api/v1/users"));
      }
      if (hasPerm(meData, "employees.view")) {
        setEmployees(await api<Employee[]>("/api/v1/employees"));
      }
      try {
        const shiftRows = await api<Shift[]>("/api/v1/shifts");
        setShifts(shiftRows.filter((s) => s.is_active !== false));
      } catch {
        setShifts([]);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const valid = new Set(people.map((p) => p.key));
    setSelectedKeys((prev) => {
      const next = new Set([...prev].filter((k) => valid.has(k)));
      return next.size === prev.size ? prev : next;
    });
  }, [people]);

  function defaultRoleId(roleList: Role[], meData: Me | null) {
    const pickable = roleList.filter(
      (r) =>
        r.is_active !== false &&
        !r.is_super_admin &&
        canAssignRoleName(meData, r.name),
    );
    return (
      pickable.find((r) => isWorkerRoleName(r.name))?.id ??
      pickable.find((r) => isOfficeManagerRoleName(r.name))?.id ??
      pickable[0]?.id ??
      ""
    );
  }

  function openCreate() {
    setFormError(null);
    setMsg(null);
    setForm({
      ...emptyForm(),
      role_id: defaultRoleId(roles, me),
      office_id: offices[0]?.id ?? "",
      shift_id: shifts[0]?.id ?? "",
    });
    setDialog({ mode: "create" });
  }

  function openEditUser(u: UserRow) {
    setFormError(null);
    setMsg(null);
    const linked = employees.find((e) => e.user_id === u.id);
    setForm({
      full_name: u.full_name,
      email: u.email,
      password: "",
      role_id: u.roles[0]?.role_id ?? "",
      office_id: u.roles[0]?.scope_office_id ?? offices[0]?.id ?? "",
      shift_id: linked?.shift_id ?? shifts[0]?.id ?? "",
      status: u.status,
    });
    setDialog({ mode: "edit-user", user: u });
  }

  function openEditEmployee(emp: Employee) {
    setFormError(null);
    setMsg(null);
    setForm({
      full_name: emp.full_name,
      email: emp.email ?? "",
      password: "",
      role_id: defaultRoleId(roles, me),
      office_id: emp.primary_office_id ?? offices[0]?.id ?? "",
      shift_id: emp.shift_id ?? shifts[0]?.id ?? "",
      status: "active",
    });
    setDialog({ mode: "edit-employee", employee: emp });
  }

  function openEditPerson(person: PersonRow) {
    if (person.user && canUsers) {
      openEditUser(person.user);
      return;
    }
    if (person.employee && canEmpUpdate) {
      openEditEmployee(person.employee);
    }
  }

  function closeDialog() {
    if (busy) return;
    setDialog({ mode: "closed" });
    setFormError(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setError(null);
    setMsg(null);

    if (isCreate) {
      if (!canCreate || !form.office_id || !selectedRole) return;
      if (needsShift && !form.shift_id) {
        setFormError("Select a shift for this person");
        return;
      }
      const pwdErr = validatePasswordStrength(form.password);
      if (pwdErr) {
        setFormError(pwdErr);
        return;
      }
      setBusy(true);
      try {
        if (selectedIsWorker) {
          const codeBase = form.email
            .trim()
            .split("@")[0]
            .replace(/[^a-zA-Z0-9]/g, "")
            .slice(0, 8)
            .toUpperCase();
          const employee_code = `W-${codeBase || "EMP"}${Date.now().toString(36).slice(-4).toUpperCase()}`;
          await api("/api/v1/employees", {
            method: "POST",
            body: JSON.stringify({
              employee_code,
              full_name: form.full_name.trim(),
              email: form.email.trim(),
              primary_office_id: form.office_id,
              shift_id: form.shift_id || null,
              create_login: true,
              login_password: form.password,
            }),
          });
          setMsg("Worker created");
        } else {
          const created = await api<{ id: string }>("/api/v1/users", {
            method: "POST",
            body: JSON.stringify({
              email: form.email.trim(),
              full_name: form.full_name.trim(),
              password: form.password,
              must_change_password: true,
            }),
          });
          const useOfficeScope = selectedIsManager;
          await api("/api/v1/role-assignments", {
            method: "POST",
            body: JSON.stringify({
              user_id: created.id,
              role_id: selectedRole.id,
              scope_type: useOfficeScope ? "OFFICE" : "ORGANIZATION",
              scope_office_id: useOfficeScope ? form.office_id : null,
              shift_id: useOfficeScope ? form.shift_id || null : null,
            }),
          });
          setMsg(`${displayRoleName(selectedRole.name)} created`);
        }
        setDialog({ mode: "closed" });
        await load();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Create failed");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (isEditUser && dialog.mode === "edit-user") {
      if (!canUsers) return;
      if (form.password.trim()) {
        const pwdErr = validatePasswordStrength(form.password);
        if (pwdErr) {
          setFormError(pwdErr);
          return;
        }
      }
      setBusy(true);
      try {
        const body: Record<string, string> = {
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          status: form.status,
        };
        if (form.password.trim()) body.password = form.password;
        await api(`/api/v1/users/${dialog.user.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        setMsg("User updated");
        setDialog({ mode: "closed" });
        await load();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Update failed");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (isEditEmployee && dialog.mode === "edit-employee") {
      if (!canEmpUpdate) return;
      setBusy(true);
      try {
        await api(`/api/v1/employees/${dialog.employee.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            full_name: form.full_name.trim(),
            email: form.email.trim() || null,
            primary_office_id: form.office_id || null,
            shift_id: form.shift_id || null,
          }),
        });
        setMsg("Worker updated");
        setDialog({ mode: "closed" });
        await load();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Update failed");
      } finally {
        setBusy(false);
      }
    }
  }

  async function setPersonActive(person: PersonRow, active: boolean) {
    if (person.isSuperAdmin) {
      setError("Cannot change Super Admin status here");
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      if (person.user && canUsers) {
        await api(`/api/v1/users/${person.user.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: active ? "active" : "disabled" }),
        });
      }
      if (person.employee && canEmpUpdate) {
        await api(`/api/v1/employees/${person.employee.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            employment_status: active ? "active" : "inactive",
          }),
        });
      }
      if (!person.user && !canEmpUpdate && person.employee) {
        setError("You do not have permission to update status");
        return;
      }
      if (person.user && !canUsers && !person.employee) {
        setError("You do not have permission to update status");
        return;
      }
      setMsg(active ? "Activated" : "Deactivated");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendTestNotification(person: PersonRow) {
    const userId = person.user?.id ?? person.employee?.user_id;
    if (!userId) {
      setError("No login account linked — cannot send notification");
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await api("/api/v1/notifications/test", {
        method: "POST",
        body: JSON.stringify({ user_id: userId }),
      });
      setMsg(`Test notification sent to ${person.full_name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test notification failed");
    } finally {
      setBusy(false);
    }
  }

  async function deletePerson(person: PersonRow) {
    if (person.isSuperAdmin) {
      setError("Cannot delete Super Admin");
      return;
    }
    const label = person.email
      ? `“${person.full_name}” (${person.email})`
      : `“${person.full_name}”`;
    if (!window.confirm(`Delete ${label}?`)) return;

    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      // Prefer employee delete when linked — it also disables the login.
      if (person.employee && (canEmpOffboard || canEmpUpdate)) {
        await api(`/api/v1/employees/${person.employee.id}`, { method: "DELETE" });
      } else if (person.user && canUsers) {
        await api(`/api/v1/users/${person.user.id}`, { method: "DELETE" });
      } else {
        setError("You do not have permission to delete this person");
        return;
      }
      setMsg("Deleted");
      if (
        (dialog.mode === "edit-user" && dialog.user.id === person.user?.id) ||
        (dialog.mode === "edit-employee" &&
          dialog.employee.id === person.employee?.id)
      ) {
        setDialog({ mode: "closed" });
      }
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        next.delete(person.key);
        return next;
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  async function bulkSetActive(active: boolean) {
    const targets = selectedPeople.filter((p) => !p.isSuperAdmin);
    if (targets.length === 0) return;
    if (
      !window.confirm(
        `${active ? "Activate" : "Deactivate"} ${targets.length} selected?`,
      )
    )
      return;

    setBusy(true);
    setError(null);
    setMsg(null);
    let failed = 0;
    for (const person of targets) {
      try {
        if (person.user && canUsers) {
          await api(`/api/v1/users/${person.user.id}`, {
            method: "PATCH",
            body: JSON.stringify({ status: active ? "active" : "disabled" }),
          });
        }
        if (person.employee && canEmpUpdate) {
          await api(`/api/v1/employees/${person.employee.id}`, {
            method: "PATCH",
            body: JSON.stringify({
              employment_status: active ? "active" : "inactive",
            }),
          });
        }
      } catch {
        failed += 1;
      }
    }
    setSelectedKeys(new Set());
    await load();
    if (failed) {
      setError(`${failed} update(s) failed`);
    } else {
      setMsg(active ? "Selected activated" : "Selected deactivated");
    }
    setBusy(false);
  }

  async function bulkDelete() {
    const targets = selectedPeople.filter((p) => !p.isSuperAdmin);
    if (targets.length === 0) return;
    if (!window.confirm(`Delete ${targets.length} selected people?`)) return;

    setBusy(true);
    setError(null);
    setMsg(null);
    let failed = 0;
    for (const person of targets) {
      try {
        if (person.employee && (canEmpOffboard || canEmpUpdate)) {
          await api(`/api/v1/employees/${person.employee.id}`, {
            method: "DELETE",
          });
        } else if (person.user && canUsers) {
          await api(`/api/v1/users/${person.user.id}`, { method: "DELETE" });
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
    setSelectedKeys(new Set());
    setDialog({ mode: "closed" });
    await load();
    if (failed) {
      setError(`${failed} delete(s) failed`);
    } else {
      setMsg("Selected deleted");
    }
    setBusy(false);
  }

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  if (!me || (!canUsers && !canEmpView && !canEmpCreate)) {
    return <p className="text-sm text-danger">You do not have access to People.</p>;
  }

  const dialogTitle = isCreate
    ? "Add person"
    : isEditUser
      ? "Edit user"
      : "Edit worker";
  const dialogDescription = isCreate
    ? "Create a worker or office user with a temporary password."
    : isEditUser
      ? "Update account details. Leave password blank to keep the current one."
      : "Update worker profile and primary office.";
  const submitLabel = isCreate ? "Create" : "Save changes";
  const submitDisabled =
    busy ||
    (isCreate &&
      (!canCreate ||
        offices.length === 0 ||
        !form.role_id ||
        (needsShift && (!form.shift_id || shifts.length === 0)))) ||
    (isEditUser && !canUsers) ||
    (isEditEmployee && (!canEmpUpdate || (needsShift && !form.shift_id)));

  const selectionCount = selectedPeople.length;

  return (
    <SoftBusyOverlay busy={busy} label="Updating people…">
    <div className="flex min-h-full w-full min-w-0 flex-col gap-6">
      <TopProgressBar active={busy} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">People</h1>
          <p className="mt-1 text-sm text-muted">
            Create, edit, and remove users and workers. Super Admin can assign any role
            except Super Admin; Office Managers can assign Worker only.
          </p>
        </div>
        {canAdd ? (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white"
          >
            Add person
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}

      <section className="rounded-card border border-border bg-surface p-5">
        {selectionCount > 0 ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-border bg-surface-2 px-3 py-2">
            <span className="mr-1 text-sm font-medium text-ink">
              {selectionCount} selected
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void bulkSetActive(true)}
              className="rounded-control border border-border bg-surface px-3 py-1.5 text-sm text-ink disabled:opacity-60"
            >
              Active
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void bulkSetActive(false)}
              className="rounded-control border border-border bg-surface px-3 py-1.5 text-sm text-ink disabled:opacity-60"
            >
              Deactivate
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void bulkDelete()}
              className="rounded-control border border-danger/30 bg-surface px-3 py-1.5 text-sm text-danger disabled:opacity-60"
            >
              Delete
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelectedKeys(new Set())}
              className="ml-auto text-sm text-muted hover:text-ink"
            >
              Clear
            </button>
          </div>
        ) : null}

        <DataTable
          rows={people}
          rowKey={(p) => p.key}
          empty="None yet."
          selectable={{
            selectedKeys,
            onChange: setSelectedKeys,
            isRowDisabled: (p) => p.isSuperAdmin,
          }}
          columns={[
            {
              key: "name",
              header: "Name",
              cell: (p) => <span className="font-medium">{p.full_name}</span>,
            },
            {
              key: "email",
              header: "Email",
              cell: (p) => (
                <span className="text-muted">{p.email || "no email"}</span>
              ),
            },
            {
              key: "status",
              header: "Status",
              cell: (p) => normalizeStatus(p.status) || "—",
            },
            {
              key: "role",
              header: "Role",
              cell: (p) => p.roleLabel,
            },
            {
              key: "office",
              header: "Office",
              cell: (p) => officeName(p.officeId),
            },
            {
              key: "shift",
              header: "Shift",
              cell: (p) => shiftName(p.employee?.shift_id),
            },
            {
              key: "actions",
              header: "Actions",
              className: "whitespace-nowrap text-right",
              cell: (p) => {
                const canEdit =
                  (p.user && canUsers) || (p.employee && canEmpUpdate);
                const canDelete =
                  !p.isSuperAdmin &&
                  ((p.employee && (canEmpOffboard || canEmpUpdate)) ||
                    (p.user && canUsers));
                const canToggleStatus =
                  !p.isSuperAdmin &&
                  ((p.user && canUsers) || (p.employee && canEmpUpdate));
                const canTestNotif =
                  canUsers && Boolean(p.user?.id ?? p.employee?.user_id);
                const active = isActiveStatus(p.status);

                return (
                  <RowActionsMenu
                    disabled={busy}
                    label={`Actions for ${p.full_name}`}
                    items={[
                      {
                        key: "active",
                        label: "Active",
                        hidden: !canToggleStatus,
                        disabled: active,
                        onClick: () => void setPersonActive(p, true),
                      },
                      {
                        key: "deactivate",
                        label: "Deactivate",
                        hidden: !canToggleStatus,
                        disabled: !active,
                        onClick: () => void setPersonActive(p, false),
                      },
                      {
                        key: "edit",
                        label: "Edit",
                        hidden: !canEdit,
                        onClick: () => openEditPerson(p),
                      },
                      {
                        key: "test-notif",
                        label: "Test notification",
                        hidden: !canTestNotif,
                        onClick: () => void sendTestNotification(p),
                      },
                      {
                        key: "delete",
                        label: "Delete",
                        danger: true,
                        hidden: !canDelete,
                        onClick: () => void deletePerson(p),
                      },
                    ]}
                  />
                );
              },
            },
          ]}
        />
      </section>

      <Modal
        open={dialogOpen}
        title={dialogTitle}
        description={dialogDescription}
        onClose={closeDialog}
        wide
      >
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Full name"
            value={form.full_name}
            onChange={(v) => setForm((f) => ({ ...f, full_name: v }))}
            required
          />
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(v) => setForm((f) => ({ ...f, email: v }))}
            required={isCreate || isEditUser}
          />

          {(isCreate || isEditUser) && (
            <div className="sm:col-span-2">
              <PasswordInput
                label={isCreate ? "Temporary password" : "New password (optional)"}
                value={form.password}
                onChange={(v) => setForm((f) => ({ ...f, password: v }))}
                required={isCreate}
                autoComplete="new-password"
                hint={PASSWORD_HINT}
                inputClassName="w-full rounded-control border border-border bg-surface-2 px-3 py-2 pr-10 text-ink"
              />
            </div>
          )}

          {isCreate ? (
            <>
              <label className="block text-sm">
                <span className="text-muted">Role</span>
                <select
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                  value={form.role_id}
                  onChange={(e) => setForm((f) => ({ ...f, role_id: e.target.value }))}
                  required
                >
                  {assignableRoles.length === 0 ? (
                    <option value="">No roles loaded</option>
                  ) : null}
                  {assignableRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {displayRoleName(r.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="text-muted">Primary office</span>
                <select
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                  value={form.office_id}
                  onChange={(e) => setForm((f) => ({ ...f, office_id: e.target.value }))}
                  required
                >
                  {offices.length === 0 ? (
                    <option value="">No offices — create one first</option>
                  ) : null}
                  {offices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="text-muted">Shift</span>
                <select
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                  value={form.shift_id}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, shift_id: e.target.value }))
                  }
                  required
                >
                  {shifts.length === 0 ? (
                    <option value="">No shifts — create one under Shifts</option>
                  ) : null}
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.start_time}–{s.end_time} · {s.grace_minutes ?? 10}m grace
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}

          {isEditUser ? (
            <label className="block text-sm">
              <span className="text-muted">Status</span>
              <select
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="active">active</option>
                <option value="disabled">disabled</option>
                <option value="locked">locked</option>
              </select>
            </label>
          ) : null}

          {isEditEmployee ? (
            <>
              <label className="block text-sm">
                <span className="text-muted">Primary office</span>
                <select
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                  value={form.office_id}
                  onChange={(e) => setForm((f) => ({ ...f, office_id: e.target.value }))}
                >
                  <option value="">—</option>
                  {offices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="text-muted">Shift</span>
                <select
                  className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                  value={form.shift_id}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, shift_id: e.target.value }))
                  }
                  required
                >
                  {shifts.length === 0 ? (
                    <option value="">No shifts</option>
                  ) : null}
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.start_time}–{s.end_time} · {s.grace_minutes ?? 10}m grace
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}

          {formError ? (
            <p className="sm:col-span-2 text-sm text-danger">{formError}</p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 sm:col-span-2 pt-1">
            <button
              type="button"
              onClick={closeDialog}
              disabled={busy}
              className="rounded-control border border-border px-4 py-2 text-sm text-ink disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitDisabled}
              className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              <BusyLabel busy={busy} idle={submitLabel} busyText="Saving…" />
            </button>
          </div>
        </form>
      </Modal>
    </div>
    </SoftBusyOverlay>
  );
}

function Input({
  label,
  value,
  onChange,
  type = "text",
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="text-muted">{label}</span>
      <input
        type={type}
        className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-ink"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
    </label>
  );
}
