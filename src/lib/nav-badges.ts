import "server-only";
import { prisma } from "./prisma";
import { dueState } from "./maintenance";
import type { NavBadges } from "./query-keys";
import { getAppSettings } from "./settings";

/**
 * Counts shown next to navbar items: things that need someone's attention.
 * Each one must be explained by the page it links to (no badge on /vehicles: that page shows nothing about documents).
 */
export async function getNavBadges(): Promise<NavBadges> {
  const [plans, pendingApprovals, parts, settings] = await Promise.all([
    prisma.maintenancePlan.findMany({
      where: { isActive: true, vehicle: { status: { not: "RETIRED" } } },
      select: { nextDueKm: true, nextDueAt: true, vehicle: { select: { currentOdometerKm: true } } },
    }),
    prisma.workOrder.count({ where: { status: "COMPLETED", approvalStatus: "PENDING" } }),
    prisma.part.findMany({ where: { isActive: true, reorderLevel: { not: null } }, select: { stockQuantity: true, reorderLevel: true } }),
    getAppSettings(),
  ]);

  const states = plans.map((p) => dueState(p, p.vehicle.currentOdometerKm).key);
  const overdue = states.filter((s) => s === "overdue").length;
  const soon = states.filter((s) => s === "soon").length;
  const lowStock = parts.filter((p) => Number(p.stockQuantity) <= Number(p.reorderLevel)).length;

  const badge = (count: number, tone: "danger" | "warning" | "primary", title: string) => (count > 0 ? { count, tone, title } : undefined);
  return {
    "/maintenance": badge(overdue + soon, overdue ? "danger" : "warning", `เลยกำหนด ${overdue} · ใกล้ถึงกำหนด ${soon}`),
    "/expenses": badge(pendingApprovals, "primary", `รออนุมัติค่าใช้จ่าย ${pendingApprovals} งาน`),
    "/parts": settings.inventoryEnabled ? badge(lowStock, "danger", `อะไหล่ต่ำกว่าจุดสั่งซื้อ ${lowStock} รายการ`) : undefined,
  };
}
