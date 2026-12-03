"use client";

import { useState } from "react";
import { ClipboardCheck, PackageMinus, PackagePlus } from "lucide-react";
import { cn } from "@/lib/cn";
import { Field, FormGrid, Input } from "@/components/ui/field";

type Kind = "IN" | "OUT" | "ADJUSTMENT";

const kinds = [
  { value: "IN", label: "รับเข้า", icon: PackagePlus },
  { value: "OUT", label: "เบิกออก", icon: PackageMinus },
  { value: "ADJUSTMENT", label: "ตรวจนับ", icon: ClipboardCheck },
] as const;

/** Fields for a manual stock movement (inside a ModalForm); the fields change with the kind of movement */
export function StockMovementFields({ partId, unit, stockQuantity }: { partId: string; unit: string; stockQuantity: number }) {
  const [kind, setKind] = useState<Kind>("IN");
  const balance = `${stockQuantity.toLocaleString("th-TH")} ${unit}`;

  return (
    <>
      <input type="hidden" name="partId" value={partId} />
      <input type="hidden" name="type" value={kind} />
      <div role="radiogroup" aria-label="ประเภทรายการ" className="grid grid-cols-3 gap-2">
        {kinds.map((k) => (
          <button
            key={k.value}
            type="button"
            role="radio"
            aria-checked={kind === k.value}
            onClick={() => setKind(k.value)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm transition-colors",
              kind === k.value ? "border-primary bg-primary-soft font-medium text-primary" : "border-border text-muted hover:text-fg",
            )}
          >
            <k.icon className="size-4" />
            {k.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">คงเหลือในระบบ {balance}</p>

      {kind === "IN" ? (
        <FormGrid>
          <Field label={`จำนวนที่รับเข้า (${unit})`} required>
            <Input name="quantity" type="number" min={0.01} step="0.01" required autoFocus />
          </Field>
          <Field label="ราคาต่อหน่วย (บาท)" hint="ราคาซื้อครั้งนี้ ไม่บังคับ">
            <Input name="unitCost" type="number" min={0} step="0.01" />
          </Field>
          <Field label="เลขที่ใบส่งของ / ใบกำกับ / PO">
            <Input name="reference" />
          </Field>
          <Field label="หมายเหตุ">
            <Input name="note" placeholder="เช่น ร้านที่ซื้อ" />
          </Field>
        </FormGrid>
      ) : kind === "OUT" ? (
        <FormGrid>
          <Field label={`จำนวนที่เบิก (${unit})`} required hint="เบิกให้ใบสั่งงาน ให้เพิ่มรายการที่ใบสั่งงานแทน">
            <Input name="quantity" type="number" min={0.01} max={stockQuantity} step="0.01" required autoFocus />
          </Field>
          <Field label="เหตุผล" required>
            <Input name="note" placeholder="เช่น ชำรุด / ใช้ในสำนักงาน" required />
          </Field>
        </FormGrid>
      ) : (
        <FormGrid>
          <Field label={`จำนวนที่นับได้จริง (${unit})`} required hint="ระบบบันทึกส่วนต่างจากยอดในระบบให้">
            <Input name="counted" type="number" min={0} step="0.01" defaultValue={stockQuantity} required autoFocus />
          </Field>
          <Field label="หมายเหตุ">
            <Input name="note" placeholder="เช่น ตรวจนับประจำเดือน" />
          </Field>
        </FormGrid>
      )}
    </>
  );
}
