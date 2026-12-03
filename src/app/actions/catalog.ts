"use server";

import { prisma } from "@/lib/prisma";
import type { ActionState } from "@/lib/action-state";
import { bool, decimal, FormError, int, oneOf, str } from "@/lib/form";
import { UserRole } from "@/generated/prisma/enums";
import { moveStock } from "@/lib/stock";
import { run } from "./run";

export async function createServiceType(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const code = str(fd, "code", "รหัส", true).toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    const s = await prisma.serviceType.create({
      data: {
        code,
        name: str(fd, "name", "ชื่องานบริการ", true),
        description: str(fd, "description"),
        defaultIntervalKm: int(fd, "defaultIntervalKm", "รอบ กม."),
        defaultIntervalMonths: int(fd, "defaultIntervalMonths", "รอบเดือน"),
      },
    });
    return `เพิ่มงานบริการ "${s.name}" แล้ว`;
  }, "รหัสงานบริการนี้มีอยู่แล้ว");
}

export async function createProvider(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const p = await prisma.serviceProvider.create({
      data: {
        name: str(fd, "name", "ชื่ออู่", true),
        isInternal: bool(fd, "isInternal"),
        contactName: str(fd, "contactName"),
        phone: str(fd, "phone"),
        email: str(fd, "email"),
        address: str(fd, "address"),
        taxId: str(fd, "taxId"),
      },
    });
    return `เพิ่ม "${p.name}" แล้ว`;
  });
}

export async function createPart(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (me) => {
    const opening = decimal(fd, "stockQuantity", "จำนวนคงเหลือ") ?? 0;
    const p = await prisma.$transaction(async (tx) => {
      const part = await tx.part.create({
        data: {
          partNumber: str(fd, "partNumber", "รหัสอะไหล่", true),
          name: str(fd, "name", "ชื่ออะไหล่", true),
          unit: str(fd, "unit") ?? "pcs",
          unitCost: decimal(fd, "unitCost", "ราคาต่อหน่วย") ?? 0,
          reorderLevel: decimal(fd, "reorderLevel", "จุดสั่งซื้อ"),
        },
      });
      if (opening > 0) await moveStock(tx, { partId: part.id, type: "OPENING", quantity: opening, unitCost: Number(part.unitCost), note: "ยอดยกมาตอนเพิ่มอะไหล่", userId: me.id });
      return part;
    });
    return `เพิ่มอะไหล่ "${p.name}" แล้ว`;
  }, "รหัสอะไหล่นี้มีอยู่แล้ว");
}

/**
 * Stock movement by hand from the parts page:
 * IN = received (quantity, optional price + supplier invoice), OUT = issued without a work order (reason required),
 * ADJUSTMENT = stock count: enter what was counted, the difference is recorded
 */
export async function recordStockMovement(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (me) => {
    const partId = str(fd, "partId", "อะไหล่", true);
    const type = oneOf(fd, "type", ["IN", "OUT", "ADJUSTMENT"] as const);
    if (!type) throw new FormError("กรุณาเลือกประเภทรายการ");
    const reference = str(fd, "reference");
    const note = type === "OUT" ? str(fd, "note", "เหตุผล", true) : str(fd, "note");

    return prisma.$transaction(async (tx) => {
      const part = await tx.part.findUniqueOrThrow({ where: { id: partId }, select: { unit: true, stockQuantity: true } });
      const unit = part.unit;
      if (type === "ADJUSTMENT") {
        const counted = decimal(fd, "counted", "จำนวนที่นับได้", true)!;
        const diff = Math.round((counted - Number(part.stockQuantity)) * 100) / 100;
        if (diff === 0) return `ยอดตรงกับระบบแล้ว (${counted.toLocaleString("th-TH")} ${unit}) ไม่ต้องปรับ`;
        const after = await moveStock(tx, { partId, type, quantity: diff, note: note ?? "ปรับยอดตามการตรวจนับ", userId: me.id });
        return `ปรับยอด ${diff > 0 ? "+" : ""}${diff.toLocaleString("th-TH")} ${unit} · คงเหลือ ${after.toLocaleString("th-TH")} ${unit}`;
      }
      const quantity = decimal(fd, "quantity", "จำนวน", true)!;
      if (quantity <= 0) throw new FormError("จำนวนต้องมากกว่า 0");
      const after = await moveStock(tx, {
        partId,
        type,
        quantity: type === "IN" ? quantity : -quantity,
        unitCost: type === "IN" ? decimal(fd, "unitCost", "ราคาต่อหน่วย") : undefined,
        reference,
        note,
        userId: me.id,
      });
      return `${type === "IN" ? "รับเข้า" : "เบิกออก"} ${quantity.toLocaleString("th-TH")} ${unit} · คงเหลือ ${after.toLocaleString("th-TH")} ${unit}`;
    });
  });
}

export async function createUser(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const email = str(fd, "email", "อีเมล", true).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new FormError("รูปแบบอีเมลไม่ถูกต้อง");
    const u = await prisma.user.create({
      data: { email, name: str(fd, "name", "ชื่อ", true), phone: str(fd, "phone"), role: oneOf(fd, "role", Object.values(UserRole)) },
    });
    return `เพิ่มผู้ใช้ ${u.name} แล้ว · ให้ผู้ใช้กด "เปิดใช้งานบัญชี" ที่หน้าเข้าสู่ระบบด้วยอีเมลนี้`;
  }, "อีเมลนี้มีอยู่ในระบบแล้ว", ["ADMIN", "MANAGER"]);
}

export async function toggleActive(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (me) => {
    const id = str(fd, "id", "รายการ", true);
    const active = fd.get("active") === "true";
    const kind = str(fd, "kind", "ประเภท", true);
    const data = { isActive: active };
    if (kind === "user") {
      if (me.role !== "ADMIN" && me.role !== "MANAGER") throw new FormError("คุณไม่มีสิทธิ์จัดการผู้ใช้งาน");
      if (id === me.id && !active) throw new FormError("ไม่สามารถปิดใช้งานบัญชีของตัวเองได้");
    }
    if (kind === "serviceType") await prisma.serviceType.update({ where: { id }, data });
    else if (kind === "provider") await prisma.serviceProvider.update({ where: { id }, data });
    else if (kind === "part") await prisma.part.update({ where: { id }, data });
    else if (kind === "user") await prisma.user.update({ where: { id }, data });
    else throw new FormError("ประเภทไม่ถูกต้อง");
    return active ? "เปิดใช้งานแล้ว" : "ปิดใช้งานแล้ว";
  });
}
