// Stock ledger: every change to Part.stockQuantity goes through moveStock(), which updates the balance
// and writes a StockMovement row in the caller's transaction
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { StockMovementType } from "@/generated/prisma/enums";
import { FormError } from "@/lib/form";

type Tx = Prisma.TransactionClient;

export type StockMove = {
  partId: string;
  type: StockMovementType;
  /** signed: + into stock, - out of stock */
  quantity: number;
  unitCost?: number | null;
  reference?: string | null;
  note?: string | null;
  workOrderId?: string | null;
  userId?: string | null;
};

/**
 * Changes a part's stock and records why. Taking stock out never goes below zero: the check and the decrement
 * are one conditional UPDATE, so two people issuing the last unit at once can't both succeed.
 * Returns the balance after the movement.
 */
export async function moveStock(tx: Tx, m: StockMove): Promise<number> {
  if (!Number.isFinite(m.quantity) || m.quantity === 0) throw new FormError("จำนวนต้องไม่เป็น 0");

  if (m.quantity < 0) {
    const { count } = await tx.part.updateMany({
      where: { id: m.partId, stockQuantity: { gte: -m.quantity } },
      data: { stockQuantity: { increment: m.quantity } },
    });
    if (count === 0) {
      const p = await tx.part.findUniqueOrThrow({ where: { id: m.partId }, select: { name: true, unit: true, stockQuantity: true } });
      throw new FormError(`สต็อก "${p.name}" ไม่พอ: คงเหลือ ${Number(p.stockQuantity).toLocaleString("th-TH")} ${p.unit} แต่ต้องการ ${(-m.quantity).toLocaleString("th-TH")} ${p.unit}`);
    }
  } else {
    await tx.part.update({ where: { id: m.partId }, data: { stockQuantity: { increment: m.quantity } } });
  }

  // Our UPDATE holds the row lock until commit, so this read sees our own balance
  const part = await tx.part.findUniqueOrThrow({ where: { id: m.partId }, select: { stockQuantity: true, unitCost: true } });
  await tx.stockMovement.create({
    data: {
      partId: m.partId,
      type: m.type,
      quantity: m.quantity,
      balanceAfter: part.stockQuantity,
      // issues and returns are valued at the part's current cost unless the caller says otherwise
      unitCost: m.unitCost ?? (m.type === "OUT" || m.type === "RETURN" ? part.unitCost : null),
      reference: m.reference ?? null,
      note: m.note ?? null,
      workOrderId: m.workOrderId ?? null,
      createdById: m.userId ?? null,
    },
  });
  return Number(part.stockQuantity);
}

/** Puts every stock part on a work order back into stock (the job was cancelled) */
export async function returnWorkOrderParts(tx: Tx, workOrder: { id: string; code: string }, userId: string) {
  const items = await tx.workOrderItem.findMany({ where: { workOrderId: workOrder.id, partId: { not: null } }, select: { partId: true, quantity: true, unitCost: true } });
  for (const item of items) {
    await moveStock(tx, {
      partId: item.partId!,
      type: "RETURN",
      quantity: Number(item.quantity),
      unitCost: Number(item.unitCost),
      note: `คืนสต็อก: ยกเลิกใบสั่งงาน ${workOrder.code}`,
      workOrderId: workOrder.id,
      userId,
    });
  }
  return items.length;
}
