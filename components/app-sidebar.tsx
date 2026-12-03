"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { NavIcon, navIconForHref } from "@/components/nav-icons";
import {
  type Me,
  type Portal,
  visibleSections,
} from "@/lib/auth";

export function AppSidebar({
  me,
  portal,
  open,
  onClose,
}: {
  me: Me | null;
  portal: Portal;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const sections = visibleSections(me, portal);
  const base = `/dashboard`;
  const expanded = open;

  function isActive(href: string) {
    const full = href ? `${base}/${href}` : base;
    if (!href) return pathname === base || pathname === `${base}/`;
    return pathname === full || pathname.startsWith(`${full}/`);
  }

  return (
    <>
      <button
        type="button"
        aria-label="Close navigation"
        className={`fixed inset-0 z-40 bg-ink/40 transition-opacity lg:hidden ${
          expanded ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
      />

      <aside
        className={[
          "flex h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-surface transition-[width,transform] duration-200 ease-out",
          // Mobile drawer
          "fixed inset-y-0 left-0 z-50",
          expanded
            ? "w-[min(18rem,88vw)] translate-x-0 shadow-lg"
            : "w-[min(18rem,88vw)] -translate-x-full",
          // Desktop: always visible — expanded text or icon rail
          "lg:static lg:z-auto lg:translate-x-0 lg:shadow-none",
          expanded ? "lg:w-[251px]" : "lg:w-16",
        ].join(" ")}
      >
        <div
          className={`flex h-14 shrink-0 items-center border-b border-border ${
            expanded ? "justify-start px-4 sm:px-5" : "justify-center px-2"
          }`}
        >
          <BrandMark size={expanded ? 28 : 26} showWordmark={expanded} />
        </div>

        <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
          {sections.map((section, sectionIndex) => (
            <div
              key={section.title}
              className={`${sectionIndex > 0 ? "mt-3 border-t border-border pt-3" : ""} mb-1`}
            >
              {expanded ? (
                <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  {section.title}
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isActive(item.href);
                  const href = item.href ? `${base}/${item.href}` : base;
                  const icon = navIconForHref(item.href);
                  return (
                    <li key={`${section.title}-${item.href || "home"}`}>
                      <Link
                        href={href}
                        title={item.label}
                        onClick={() => {
                          if (window.matchMedia("(max-width: 1023px)").matches) {
                            onClose();
                          }
                        }}
                        className={`flex items-center rounded-control text-sm transition duration-micro ${
                          expanded
                            ? "gap-2 px-3 py-2"
                            : "justify-center px-0 py-2.5"
                        } ${
                          active
                            ? "bg-primary/10 font-semibold text-primary"
                            : "text-ink hover:bg-surface-2"
                        }`}
                      >
                        {expanded ? (
                          active ? (
                            <span className="h-4 w-1 shrink-0 rounded-full bg-accent" />
                          ) : (
                            <span className="w-1 shrink-0" />
                          )
                        ) : null}
                        <NavIcon
                          name={icon}
                          className={`h-5 w-5 shrink-0 ${
                            active ? "text-primary" : "text-ink"
                          }`}
                        />
                        {expanded ? (
                          <span className="truncate">{item.label}</span>
                        ) : (
                          <span className="sr-only">{item.label}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
