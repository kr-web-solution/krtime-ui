"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { BusyLabel, SoftBusyOverlay, TopProgressBar } from "@/components/busy";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { type Me, displayRoleName, hasPerm, normalizeMe } from "@/lib/auth";

type Permission = {
  code: string;
  module: string;
  description: string;
  allowed_scopes: string[];
};

type RolePermission = {
  permission_code: string;
  max_scope: string;
};

type Role = {
  id: string;
  name: string;
  description: string | null;
  is_system_template: boolean;
  is_active: boolean;
  is_super_admin: boolean;
  sort_order: number;
  assignment_count: number;
  permissions: RolePermission[];
};

const emptyForm = {
  name: "",
  description: "",
  is_active: true,
};

export default function RolesPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [catalog, setCatalog] = useState<Permission[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [selectedPerms, setSelectedPerms] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  type DragVisual = {
    id: string;
    width: number;
    height: number;
    offsetY: number;
    listLeft: number;
    startY: number;
    y: number;
    /** Insert index in the list excluding the dragged role. */
    insertIndex: number;
    fromIndex: number;
  };

  const [drag, setDrag] = useState<DragVisual | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const dragRef = useRef<DragVisual | null>(null);
  const didDragRef = useRef(false);
  const rolesRef = useRef(roles);
  rolesRef.current = roles;
  const pointerIdRef = useRef<number | null>(null);

  const canCreate = hasPerm(me, "roles.create");
  const canUpdate = hasPerm(me, "roles.update");
  const canDelete = hasPerm(me, "roles.delete");
  const canAssignPerms = hasPerm(me, "permissions.assign");
  const selected = roles.find((r) => r.id === selectedId) ?? null;
  const locked = Boolean(selected?.is_super_admin);

  const sorted = useMemo(
    () =>
      [...roles].sort((a, b) => {
        if (a.is_super_admin && !b.is_super_admin) return -1;
        if (!a.is_super_admin && b.is_super_admin) return 1;
        return a.sort_order - b.sort_order || a.name.localeCompare(b.name);
      }),
    [roles],
  );

  const movable = useMemo(
    () => sorted.filter((r) => !r.is_super_admin),
    [sorted],
  );
  const movableRef = useRef(movable);
  movableRef.current = movable;

  function sortRoles(list: Role[]) {
    return [...list].sort((a, b) => {
      if (a.is_super_admin && !b.is_super_admin) return -1;
      if (!a.is_super_admin && b.is_super_admin) return 1;
      return a.sort_order - b.sort_order || a.name.localeCompare(b.name);
    });
  }

  function commitOrder(fromIndex: number, insertIndex: number) {
    const ordered = sortRoles(rolesRef.current);
    const sa = ordered.filter((r) => r.is_super_admin);
    const move = ordered.filter((r) => !r.is_super_admin);
    if (fromIndex < 0 || fromIndex >= move.length) return;

    // insertIndex is measured against the list WITHOUT the dragged item
    const item = move[fromIndex];
    const without = move.filter((_, i) => i !== fromIndex);
    const to = Math.max(0, Math.min(without.length, insertIndex));
    if (to === fromIndex) return; // same final slot

    const next = [...without];
    next.splice(to, 0, item);
    const updated = [...sa, ...next].map((role, index) => ({
      ...role,
      sort_order: role.is_super_admin ? 0 : index * 10,
    }));
    rolesRef.current = updated;
    setRoles(updated);
    void persistOrder();
  }

  async function persistOrder() {
    const ordered = sortRoles(rolesRef.current);
    try {
      await api("/api/v1/roles/reorder", {
        method: "PUT",
        body: JSON.stringify({ role_ids: ordered.map((r) => r.id) }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reorder failed");
      await load(selectedId);
    }
  }

  function insertIndexFromY(clientY: number, excludeId: string) {
    const others = movableRef.current.filter((r) => r.id !== excludeId);
    if (others.length === 0) return 0;
    for (let i = 0; i < others.length; i++) {
      const el = itemRefs.current.get(others[i].id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (clientY < mid) return i;
    }
    return others.length;
  }

  function clearDragChrome() {
    dragRef.current = null;
    pointerIdRef.current = null;
    setDrag(null);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }

  function endDrag(clientY?: number) {
    const cur = dragRef.current;
    if (!cur) return;
    const moved = didDragRef.current;
    const roleId = cur.id;
    const insertIndex =
      clientY != null ? insertIndexFromY(clientY, cur.id) : cur.insertIndex;
    const fromIndex = cur.fromIndex;
    clearDragChrome();
    if (moved) {
      commitOrder(fromIndex, insertIndex);
    } else {
      const role = rolesRef.current.find((r) => r.id === roleId);
      if (role) fillFromRole(role);
    }
  }

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const cur = dragRef.current;
      if (!cur) return;
      if (!didDragRef.current && Math.abs(e.clientY - cur.startY) > 5) {
        didDragRef.current = true;
        document.body.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
        setDrag({ ...cur });
      }
      if (!didDragRef.current) return;
      const insertIndex = insertIndexFromY(e.clientY, cur.id);
      const next: DragVisual = {
        ...cur,
        y: e.clientY,
        insertIndex,
      };
      dragRef.current = next;
      setDrag(next);
    }

    function onUp(e: PointerEvent) {
      if (!dragRef.current) return;
      endDrag(e.clientY);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onPointerDownRole(role: Role, e: React.PointerEvent) {
    if (e.button !== 0) return;

    // Click-to-edit for Super Admin (not draggable)
    if (role.is_super_admin) {
      fillFromRole(role);
      return;
    }

    // Pending drag — click selects; move past threshold starts reorder
    if (!canUpdate) {
      fillFromRole(role);
      return;
    }

    const el = itemRefs.current.get(role.id);
    const list = listRef.current;
    if (!el || !list) return;
    const rect = el.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const fromIndex = movableRef.current.findIndex((r) => r.id === role.id);
    if (fromIndex < 0) return;
    didDragRef.current = false;
    pointerIdRef.current = e.pointerId;
    const next: DragVisual = {
      id: role.id,
      width: rect.width,
      height: rect.height,
      offsetY: e.clientY - rect.top,
      listLeft: listRect.left,
      startY: e.clientY,
      y: e.clientY,
      insertIndex: fromIndex,
      fromIndex,
    };
    dragRef.current = next;
    // Do not setDrag yet — keep row clickable until movement starts
  }

  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const perm of catalog) {
      const list = map.get(perm.module) ?? [];
      list.push(perm);
      map.set(perm.module, list);
    }
    return Array.from(map.entries());
  }, [catalog]);

  async function load(keepId?: string | null) {
    try {
      const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
      setMe(meData);
      const [roleData, permData] = await Promise.all([
        api<Role[]>("/api/v1/roles"),
        api<Permission[]>("/api/v1/permissions"),
      ]);
      setRoles(roleData);
      setCatalog(permData);
      setError(null);
      if (keepId && roleData.some((r) => r.id === keepId)) {
        const next = roleData.find((r) => r.id === keepId);
        if (next) fillFromRole(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load roles");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only
  }, []);

  function fillFromRole(role: Role) {
    setSelectedId(role.id);
    setForm({
      name: role.name,
      description: role.description ?? "",
      is_active: role.is_active,
    });
    setSelectedPerms(
      Object.fromEntries(role.permissions.map((p) => [p.permission_code, p.max_scope])),
    );
    setMsg(null);
  }

  function startCreate() {
    setSelectedId(null);
    setForm(emptyForm);
    setSelectedPerms({});
    setMsg(null);
  }

  function togglePermission(perm: Permission) {
    if (locked || !canAssignPerms) return;
    setSelectedPerms((current) => {
      const next = { ...current };
      if (perm.code in next) {
        delete next[perm.code];
      } else {
        next[perm.code] = perm.allowed_scopes[0] ?? "ORGANIZATION";
      }
      return next;
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (locked) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const perms = Object.entries(selectedPerms).map(([permission_code, max_scope]) => ({
        permission_code,
        max_scope,
      }));
      if (selectedId) {
        if (canUpdate) {
          await api(`/api/v1/roles/${selectedId}`, {
            method: "PATCH",
            body: JSON.stringify({
              name: form.name.trim(),
              description: form.description.trim() || null,
              is_active: form.is_active,
            }),
          });
        }
        if (canAssignPerms) {
          await api(`/api/v1/roles/${selectedId}/permissions`, {
            method: "PUT",
            body: JSON.stringify({ permissions: perms }),
          });
        }
        setMsg("Role updated");
        await load(selectedId);
      } else if (canCreate) {
        const created = await api<Role>("/api/v1/roles", {
          method: "POST",
          body: JSON.stringify({
            name: form.name.trim(),
            description: form.description.trim() || null,
            permissions: perms,
          }),
        });
        setMsg("Role created");
        await load(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function removeRole() {
    if (!selected || locked || !canDelete) return;
    if (selected.assignment_count > 0) {
      setError("Unassign this role from all users before deleting it");
      return;
    }
    if (!window.confirm(`Delete role “${displayRoleName(selected.name)}”?`)) return;
    setBusy(true);
    try {
      await api(`/api/v1/roles/${selected.id}`, { method: "DELETE" });
      setMsg("Role deleted");
      startCreate();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <PageSkeleton variant="split" />;
  }

  return (
    <SoftBusyOverlay busy={busy} label="Saving role…">
    <div className="space-y-6">
      <TopProgressBar active={busy} />
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Roles</h1>
        <p className="mt-1 text-sm text-muted">
          Top roles are higher in hierarchy (like Discord). Drag to reorder. Super Admin
          stays at the top.
        </p>
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {msg ? <p className="text-sm text-success">{msg}</p> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(240px,320px)_minmax(0,1fr)]">
        <section className="rounded-card border border-border bg-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink">Hierarchy</h2>
            {canCreate ? (
              <button type="button" onClick={startCreate} className="text-sm text-primary">
                + New
              </button>
            ) : null}
          </div>
          <ul ref={listRef} className="relative space-y-1 select-none pb-3">
            {sorted.map((role) => {
              const active = selectedId === role.id;
              const isDragging = Boolean(drag && drag.id === role.id && didDragRef.current);
              const others = drag
                ? movable.filter((r) => r.id !== drag.id)
                : [];
              const idxInOthers = others.findIndex((r) => r.id === role.id);
              const showLineBefore =
                Boolean(drag) &&
                didDragRef.current &&
                !role.is_super_admin &&
                !isDragging &&
                idxInOthers === drag!.insertIndex;
              const showLineAfter =
                Boolean(drag) &&
                didDragRef.current &&
                !isDragging &&
                others[others.length - 1]?.id === role.id &&
                drag!.insertIndex >= others.length;

              return (
                <li
                  key={role.id}
                  ref={(node) => {
                    if (node) itemRefs.current.set(role.id, node);
                    else itemRefs.current.delete(role.id);
                  }}
                  onPointerDown={(e) => onPointerDownRole(role, e)}
                  className={`relative rounded-control px-2 py-2 text-sm transition-[background-color,opacity] duration-150 ease-out ${
                    active && !isDragging
                      ? "bg-primary/10 text-primary"
                      : "text-ink hover:bg-surface-2"
                  } ${
                    canUpdate && !role.is_super_admin
                      ? "cursor-grab touch-none"
                      : "cursor-pointer"
                  }`}
                  style={
                    isDragging && drag
                      ? { height: drag.height, padding: 0 }
                      : undefined
                  }
                >
                  {showLineBefore ? (
                    <span className="pointer-events-none absolute -top-[3px] left-0 right-0 z-20 h-0.5 rounded-full bg-success shadow-[0_0_0_1px_rgba(34,197,94,0.25)]" />
                  ) : null}

                  {isDragging ? (
                    <div className="h-full w-full rounded-control bg-surface-2/70 ring-1 ring-dashed ring-border" />
                  ) : (
                    <div className="w-full text-left">
                      <span className="font-medium">{displayRoleName(role.name)}</span>
                      <br />
                      <span className="text-xs text-muted line-clamp-2">
                        {role.description || "No description"}
                      </span>
                    </div>
                  )}

                  {showLineAfter ? (
                    <span className="pointer-events-none absolute -bottom-[3px] left-0 right-0 z-20 h-0.5 rounded-full bg-success shadow-[0_0_0_1px_rgba(34,197,94,0.25)]" />
                  ) : null}
                </li>
              );
            })}
          </ul>

          {drag && typeof document !== "undefined"
            ? createPortal(
                <div
                  className="pointer-events-none fixed z-[9999] rounded-control border border-border bg-surface px-2 py-2 text-sm text-ink shadow-lg"
                  style={{
                    width: drag.width,
                    left: drag.listLeft,
                    top: drag.y - drag.offsetY,
                    opacity: 0.96,
                  }}
                >
                  {(() => {
                    const role = roles.find((r) => r.id === drag.id);
                    if (!role) return null;
                    return (
                      <>
                        <span className="font-medium">
                          {displayRoleName(role.name)}
                        </span>
                        <br />
                        <span className="text-xs text-muted line-clamp-2">
                          {role.description || "No description"}
                        </span>
                      </>
                    );
                  })()}
                </div>,
                document.body,
              )
            : null}
        </section>

        <section className="rounded-card border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">
              {selectedId ? (locked ? "Super Admin" : "Edit role") : "Create role"}
            </h2>
            {selectedId && canDelete && !locked ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void removeRole()}
                className="text-sm text-danger"
              >
                Delete
              </button>
            ) : null}
          </div>
          {locked ? (
            <p className="mt-2 text-sm text-muted">
              Super Admin permissions are locked and this role cannot be deleted.
            </p>
          ) : null}

          <form onSubmit={save} className="mt-4 space-y-4">
            <label className="block text-sm">
              <span className="text-muted">Name</span>
              <input
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                value={form.name}
                disabled={locked || (!canUpdate && !!selectedId)}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Description</span>
              <textarea
                className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2"
                rows={2}
                value={form.description}
                disabled={locked || (!canUpdate && !!selectedId)}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Short plain description"
              />
            </label>

            <div>
              <p className="text-sm font-medium text-ink">Permissions</p>
              <div className="mt-2 max-h-80 space-y-4 overflow-y-auto pr-1">
                {grouped.map(([module, perms]) => (
                  <div key={module}>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                      {module}
                    </p>
                    <ul className="mt-1 space-y-1">
                      {perms.map((perm) => {
                        const on = perm.code in selectedPerms;
                        return (
                          <li key={perm.code}>
                            <label className="flex cursor-pointer items-start gap-2 rounded-control px-2 py-1.5 hover:bg-surface-2">
                              <input
                                type="checkbox"
                                className="mt-1"
                                checked={on}
                                disabled={locked || !canAssignPerms}
                                onChange={() => togglePermission(perm)}
                              />
                              <span className="min-w-0">
                                <span className="text-sm text-ink">{perm.code}</span>
                                <br />
                                <span className="text-xs text-muted">{perm.description}</span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            {!locked && (canCreate || canUpdate || canAssignPerms) ? (
              <button
                type="submit"
                disabled={busy}
                className="rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                <BusyLabel
                  busy={busy}
                  idle={selectedId ? "Save changes" : "Create role"}
                  busyText="Saving…"
                />
              </button>
            ) : null}
          </form>
        </section>
      </div>
    </div>
    </SoftBusyOverlay>
  );
}
