export type Me = {
  id: string;
  email: string;
  full_name: string;
  organization_id: string;
  employee_id: string | null;
  must_change_password: boolean;
  permissions: Record<string, string>;
  office_ids: string[];
  roles: string[];
  is_super_admin: boolean;
};

export type Portal = "super" | "office";

export function hasPerm(me: Me | null, code: string): boolean {
  if (!me) return false;
  if (me.is_super_admin) return true;
  return code in (me.permissions ?? {});
}

export function normalizeMe(
  raw: Partial<Me> & Pick<Me, "id" | "email" | "full_name" | "organization_id">,
): Me {
  return {
    id: raw.id,
    email: raw.email,
    full_name: raw.full_name,
    organization_id: raw.organization_id,
    employee_id: raw.employee_id ?? null,
    must_change_password: Boolean(raw.must_change_password),
    permissions: raw.permissions ?? {},
    office_ids: raw.office_ids ?? [],
    roles: raw.roles ?? [],
    is_super_admin: Boolean(raw.is_super_admin),
  };
}

export function canAccessSuperPortal(me: Me): boolean {
  if (me.is_super_admin) return true;
  return Object.values(me.permissions ?? {}).some((s) => s === "ORGANIZATION");
}

/** True when /me includes role/grant payload (API restarted with grants). */
export function hasRolePayload(me: Me): boolean {
  return (
    me.is_super_admin ||
    (me.roles?.length ?? 0) > 0 ||
    Object.keys(me.permissions ?? {}).length > 0 ||
    (me.office_ids?.length ?? 0) > 0
  );
}

/** Office Manager display role; DB may still say "Office Admin". */
export const OFFICE_MANAGER_ROLE_NAMES = ["Office Manager", "Office Admin"] as const;

function normRole(name: string): string {
  return name.trim().toLowerCase().replace(/[_-]+/g, " ");
}

export function isOfficeManagerRoleName(name: string | null | undefined): boolean {
  if (!name) return false;
  const n = normRole(name);
  return n === "office manager" || n === "office admin";
}

/** Worker display role; DB may say Worker, WORKER, or legacy Employee. */
export function isWorkerRoleName(name: string | null | undefined): boolean {
  if (!name) return false;
  const n = normRole(name);
  return n === "worker" || n === "employee";
}

export function displayRoleName(name: string): string {
  if (isOfficeManagerRoleName(name)) return "Office Manager";
  if (isWorkerRoleName(name)) return "Worker";
  return name;
}

/**
 * Who may assign which roles from People:
 * - Super Admin / Owner: any role except Super Admin
 * - Office Manager (and anyone else): Worker only
 */
export function canAssignRoleName(me: Me | null, roleName: string): boolean {
  if (!me) return false;
  if (
    roleName === "Super Admin" ||
    roleName.toLowerCase().includes("super admin")
  ) {
    return false;
  }
  if (me.is_super_admin) return true;
  return isWorkerRoleName(roleName);
}

export function hasOfficeManagerRole(me: Me | null): boolean {
  return (me?.roles ?? []).some((r) => isOfficeManagerRoleName(r));
}

export function canAccessOfficePortal(me: Me): boolean {
  if (me.is_super_admin) return false;
  // Org-wide Super Admin / HR must use Super Admin portal
  if (canAccessSuperPortal(me) && !hasOfficeManagerRole(me)) {
    return false;
  }
  if (hasOfficeManagerRole(me)) return true;
  if ((me.office_ids ?? []).length > 0) return true;
  return Object.values(me.permissions ?? {}).some(
    (s) => s === "OFFICE" || s === "TEAM",
  );
}

export function isOfficeAdminOnly(me: Me | null): boolean {
  if (!me || me.is_super_admin) return false;
  return !canAccessSuperPortal(me) && canAccessOfficePortal(me);
}

export function detectPortal(me: Me): Portal {
  if (canAccessSuperPortal(me)) return "super";
  return "office";
}

export type NavItem = {
  href: string;
  label: string;
  permission?: string;
  /** Show if user has any of these permissions (OR). */
  permissionAny?: string[];
  portals: Portal[];
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Main",
    items: [
      { href: "", label: "Dashboard", portals: ["super", "office"] },
      {
        href: "attendance",
        label: "Live attendance",
        permissionAny: ["attendance.view", "presence.view"],
        portals: ["super", "office"],
      },
      {
        href: "hr",
        label: "HR desk",
        permission: "leave.approve",
        portals: ["super", "office"],
      },
    ],
  },
  {
    title: "Setup",
    items: [
      {
        href: "offices",
        label: "Offices",
        permission: "offices.view",
        portals: ["super", "office"],
      },
      {
        href: "people",
        label: "People",
        permissionAny: ["users.manage", "employees.view"],
        portals: ["super", "office"],
      },
      {
        href: "shifts",
        label: "Shifts",
        permissionAny: ["shifts.manage", "employees.view", "attendance.view"],
        portals: ["super", "office"],
      },
      {
        href: "devices",
        label: "Trusted devices",
        permissionAny: ["devices.view", "devices.approve", "devices.revoke"],
        portals: ["super", "office"],
      },
      {
        href: "roles",
        label: "Roles",
        permission: "roles.view",
        portals: ["super"],
      },
    ],
  },
  {
    title: "KRTime Kiosk",
    items: [
      {
        href: "kiosks",
        label: "Manage & display",
        permission: "kiosks.manage",
        portals: ["super", "office"],
      },
    ],
  },
  {
    title: "Finance",
    items: [
      {
        href: "payroll",
        label: "Payroll",
        permission: "payroll.prepare",
        portals: ["super"],
      },
      {
        href: "payslips",
        label: "Payslips",
        permission: "payslips.generate",
        portals: ["super"],
      },
    ],
  },
];

export function visibleSections(me: Me | null, portal: Portal): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (!item.portals.includes(portal)) return false;
      if (item.permissionAny?.length) {
        return item.permissionAny.some((code) => hasPerm(me, code));
      }
      if (!item.permission) return true;
      return hasPerm(me, item.permission);
    }),
  })).filter((section) => section.items.length > 0);
}

/** @deprecated use visibleSections */
export function visibleNav(me: Me | null) {
  const portal = me ? detectPortal(me) : "super";
  return visibleSections(me, portal).flatMap((s) => s.items);
}
