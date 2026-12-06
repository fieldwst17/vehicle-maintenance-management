import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowLeftRight, Minus, Package, PackagePlus, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { createPart, recordStockMovement, toggleActive } from "@/app/actions/catalog";
import { StockMovementFields } from "@/components/forms/stock-movement-fields";
import { ActionButton, ModalForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, NoSearchResults, PageHeader, StatCard, Table, TableSkeleton, Td, Th, Tr, Toolbar } from "@/components/ui/data";
import { ClearFilters, FilterSelect, SearchInput } from "@/components/ui/filters";
import { getParam, getSearchQuery, matchesSearch } from "@/lib/search";
import { Field, FormGrid, Input } from "@/components/ui/field";
import { formatMoney, formatNumber, toNumber } from "@/lib/format";
import Link from "next/link";
import { getAppSettings } from "@/lib/settings";

export const metadata = { title: "อะไหล่ & สต็อก" };

export default function PartsPage({ searchParams }: PageProps<"/parts">) {
  return (
    <>
      <PageHeader
        icon={<Package />}
        title="อะไหล่ & สต็อก"
        description="อะไหล่ที่ใช้ในใบสั่งงานจะถูกตัดสต็อกอัตโนมัติ · ทุกการเปลี่ยนแปลงถูกบันทึกเป็นประวัติความเคลื่อนไหว"
        actions={
          <ModalForm action={createPart} triggerLabel="เพิ่มอะไหล่" triggerIcon={<Plus />} title="เพิ่มอะไหล่" icon={<PackagePlus />}>
            <FormGrid>
              <Field label="รหัสอะไหล่" required>
                <Input name="partNumber" required autoFocus />
              </Field>
              <Field label="ชื่ออะไหล่" required>
                <Input name="name" placeholder="เช่น น้ำมันเครื่อง 5W-30" required />
              </Field>
              <Field label="หน่วย">
                <Input name="unit" placeholder="ชิ้น / ลิตร / ชุด" defaultValue="ชิ้น" />
              </Field>
              <Field label="ราคาต่อหน่วย (บาท)">
                <Input name="unitCost" type="number" min={0} step="0.01" />
              </Field>
              <Field label="จำนวนคงเหลือเริ่มต้น">
                <Input name="stockQuantity" type="number" min={0} step="0.01" />
              </Field>
              <Field label="จุดสั่งซื้อ" hint="เตือนเมื่อสต็อกต่ำกว่าค่านี้">
                <Input name="reorderLevel" type="number" min={0} step="0.01" />
              </Field>
            </FormGrid>
          </ModalForm>
        }
      />
      <Suspense fallback={null}>
        <StockOffNotice />
      </Suspense>
      <Suspense fallback={<Card><TableSkeleton rows={8} /></Card>}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/parts">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const q = getSearchQuery(sp);
  const stock = getParam(sp, "stock"); // low | out | ok
  const active = getParam(sp, "active"); // 1 | 0
  const filtered = Boolean(q || stock || active);
  const parts = await prisma.part.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] });
  const low = parts.filter((p) => p.isActive && p.reorderLevel !== null && toNumber(p.stockQuantity) <= toNumber(p.reorderLevel));
  const stockValue = parts.reduce((a, p) => a + toNumber(p.stockQuantity) * toNumber(p.unitCost), 0);
  const isOut = (p: (typeof parts)[number]) => toNumber(p.stockQuantity) <= 0;
  // Stat cards cover every part; the table follows the search and filters
  const visible = parts.filter(
    (p) =>
      matchesSearch(q, p.name, p.partNumber) &&
      (stock !== "low" || low.includes(p)) &&
      (stock !== "out" || isOut(p)) &&
      (stock !== "ok" || (!low.includes(p) && !isOut(p))) &&
      (active !== "1" || p.isActive) &&
      (active !== "0" || !p.isActive),
  );

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="รายการอะไหล่" value={formatNumber(parts.length)} icon={<Package />} />
        <StatCard label="ต่ำกว่าจุดสั่งซื้อ" value={formatNumber(low.length)} icon={<Minus />} accent={low.length ? "danger" : "success"} delay={60} />
        <StatCard label="มูลค่าสต็อก" value={formatMoney(stockValue)} icon={<PackagePlus />} accent="info" delay={120} />
      </div>
      <Toolbar search={<SearchInput placeholder="ค้นหาชื่อหรือรหัสอะไหล่…" />}>
        <FilterSelect
          param="stock"
          label="สต็อก"
          options={[
            { value: "low", label: "ต่ำกว่าจุดสั่งซื้อ", count: low.length },
            { value: "out", label: "หมดสต็อก", count: parts.filter(isOut).length },
            { value: "ok", label: "สต็อกปกติ" },
          ]}
        />
        <FilterSelect param="active" label="การใช้งาน" options={[{ value: "1", label: "ใช้งานอยู่" }, { value: "0", label: "ปิดใช้งาน" }]} />
        <ClearFilters params={["stock", "active"]} />
      </Toolbar>
      <Card className="animate-fade-up overflow-hidden">
        {visible.length === 0 && filtered ? (
          <NoSearchResults q={q} />
        ) : parts.length === 0 ? (
          <EmptyState icon={<Package />} title="ยังไม่มีอะไหล่ในระบบ" />
        ) : (
          <Table>
            <thead>
              <tr><Th>อะไหล่</Th><Th className="text-right">ราคา/หน่วย</Th><Th className="text-right">คงเหลือ</Th><Th>สต็อก</Th><Th /></tr>
            </thead>
            <tbody>
              {visible.map((p) => {
                const isLow = low.includes(p);
                return (
                  <Tr key={p.id} className={p.isActive ? "" : "opacity-55"}>
                    <Td>
                      <Link href={`/parts/${p.id}`} className="font-medium hover:text-primary hover:underline underline-offset-2">{p.name}</Link>
                      <p className="font-mono text-xs text-muted">{p.partNumber}</p>
                    </Td>
                    <Td className="text-right tabular-nums">{formatMoney(p.unitCost)}</Td>
                    <Td className="text-right">
                      <span className="font-semibold tabular-nums">{formatNumber(p.stockQuantity)}</span> <span className="text-xs text-muted">{p.unit}</span>
                      {isLow ? <div className="mt-1"><Badge tone="danger" dot pulse>ใกล้หมด</Badge></div> : null}
                    </Td>
                    <Td>
                      <ModalForm
                        action={recordStockMovement}
                        triggerLabel="รับเข้า / เบิก / ตรวจนับ"
                        triggerIcon={<ArrowLeftRight />}
                        triggerVariant="soft"
                        triggerSize="sm"
                        title={`ความเคลื่อนไหวสต็อก · ${p.name}`}
                        icon={<ArrowLeftRight />}
                      >
                        <StockMovementFields partId={p.id} unit={p.unit} stockQuantity={toNumber(p.stockQuantity)} />
                      </ModalForm>
                    </Td>
                    <Td className="text-right">
                      <ActionButton action={toggleActive} fields={{ kind: "part", id: p.id, active: String(!p.isActive) }} variant="ghost">
                        {p.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                      </ActionButton>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

/** The company turned the stock off in settings: say so (the menu is hidden, but the page is still reachable) */
async function StockOffNotice() {
  await connection();
  if ((await getAppSettings()).inventoryEnabled) return null;
  return (
    <p className="mb-6 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning animate-fade-up">
      ตอนนี้ปิดการใช้คลังอะไหล่อยู่ ใบสั่งงานจะไม่เบิกหรือตัดสต็อกจากหน้านี้ ·{" "}
      <Link href="/settings" className="font-medium underline underline-offset-2">เปิดได้ที่ตั้งค่าระบบ</Link>
    </p>
  );
}
