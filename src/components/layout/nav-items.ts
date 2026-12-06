import { CalendarClock, Car, ClipboardList, Coins, LayoutDashboard, Package, Settings, Users, Warehouse, Wrench, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };
/** collapsed: shown as one dropdown in the desktop navbar instead of inline links */
export type NavGroup = { label: string; items: NavItem[]; collapsed?: boolean };

export const navGroups: NavGroup[] = [
  {
    label: "ภาพรวม",
    items: [{ href: "/", label: "แดชบอร์ด", icon: LayoutDashboard }],
  },
  {
    label: "งานซ่อมบำรุง",
    items: [
      { href: "/vehicles", label: "ยานพาหนะ", icon: Car },
      { href: "/work-orders", label: "ใบสั่งงานซ่อม", icon: ClipboardList },
      { href: "/maintenance", label: "แผนบำรุงรักษา", icon: CalendarClock },
      { href: "/expenses", label: "ค่าใช้จ่าย & อนุมัติ", icon: Coins },
    ],
  },
  {
    label: "ข้อมูลหลัก",
    collapsed: true,
    items: [
      { href: "/service-types", label: "ประเภทงานบริการ", icon: Wrench },
      { href: "/providers", label: "อู่ / ศูนย์บริการ", icon: Warehouse },
      { href: "/parts", label: "อะไหล่ & สต็อก", icon: Package },
      { href: "/users", label: "ผู้ใช้งาน", icon: Users },
      { href: "/settings", label: "ตั้งค่าระบบ", icon: Settings },
    ],
  },
];
