import type { IconType } from "react-icons";
import {
  HiOutlineBuildingOffice2,
  HiOutlineClock,
  HiOutlineDocumentText,
  HiOutlineDevicePhoneMobile,
  HiOutlineBanknotes,
  HiOutlineComputerDesktop,
  HiOutlineMapPin,
  HiOutlineRectangleGroup,
  HiOutlineShieldCheck,
  HiOutlineUsers,
  HiOutlineClipboardDocumentList,
} from "react-icons/hi2";

const ICONS: Record<string, IconType> = {
  dashboard: HiOutlineRectangleGroup,
  attendance: HiOutlineClock,
  presence: HiOutlineMapPin,
  hr: HiOutlineClipboardDocumentList,
  offices: HiOutlineBuildingOffice2,
  people: HiOutlineUsers,
  devices: HiOutlineDevicePhoneMobile,
  roles: HiOutlineShieldCheck,
  kiosks: HiOutlineComputerDesktop,
  payroll: HiOutlineBanknotes,
  payslips: HiOutlineDocumentText,
};

export function NavIcon({
  name,
  className = "h-5 w-5",
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICONS[name] ?? HiOutlineRectangleGroup;
  return <Icon className={className} aria-hidden />;
}

export function navIconForHref(href: string): string {
  if (!href) return "dashboard";
  if (href.startsWith("attendance")) return "attendance";
  if (href.startsWith("presence")) return "presence";
  if (href.startsWith("hr")) return "hr";
  if (href.startsWith("offices")) return "offices";
  if (href.startsWith("people")) return "people";
  if (href.startsWith("devices")) return "devices";
  if (href.startsWith("roles")) return "roles";
  if (href.startsWith("kiosks")) return "kiosks";
  if (href.startsWith("payroll")) return "payroll";
  if (href.startsWith("payslips")) return "payslips";
  return "dashboard";
}
