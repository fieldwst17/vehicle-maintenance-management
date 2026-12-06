import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeftRight, ChevronLeft, History, Package, PackageMinus, PackagePlus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { recordStockMovement } from "@/app/actions/catalog";
import { StockMovementFields } from "@/components/forms/stock-movement-fields";
import { ModalForm } from "@/components/ui/action-form";
import { Badge, LabelBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Skeleton, StatCard, Table, Td, Th, Tr } from "@/components/ui/data";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMoney, formatNumber, toNumber } from "@/lib/format";
import { stockMovementType } from "@/lib/labels";

/** Tab title: the part's name */
export async function generateMetadata({ params }: PageProps<"/parts/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { title: "ความเคลื่อนไหวสต็อก" };
  const part = await prisma.part.findUnique({ where: { id }, select: { name: true } });
  return { title: part ? `${part.name} · สต็อก` : "ความเคลื่อนไหวสต็อก" };
}

const LEDGER_LIMIT = 200;

export default function PartDetailPage({ params }: PageProps<"/parts/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <PartDetail params={params} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-16 w-80" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}

async function PartDetail({ params }: { params: PageProps<"/parts/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [part, movements, last30] = await Promise.all([
    prisma.part.findUnique({ where: { id } }),
    prisma.stockMovement.findMany({
      where: { partId: id },
      orderBy: { createdAt: "desc" },
      take: LEDGER_LIMIT,
      include: { workOrder: { select: { id: true, code: true } }, createdBy: { select: { name: true } } },
    }),
    prisma.stockMovement.groupBy({ by: ["type"], where: { partId: id, createdAt: { gte: since } }, _sum: { quantity: true } }),
  ]);
  if (!part) notFound();

  const sumOf = (t: string) => toNumber(last30.find((g) => g.type === t)?._sum.quantity ?? 0);
  const in30 = sumOf("IN");
  const out30 = -sumOf("OUT") - sumOf("RETURN"); // net issued to work orders / by hand
  const isLow = part.reorderLevel !== null && toNumber(part.stockQuantity) <= toNumber(part.reorderLevel);

  return (
    <>
      <PageHeader
        breadcrumb={
          <Link href="/parts" className="inline-flex items-center gap-1 transition-colors hover:text-primary">
            <ChevronLeft className="size-4" /> อะไหล่ทั้งหมด
          </Link>
        }
        icon={<Package />}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {part.name}
            {isLow ? <Badge tone="danger" dot pulse>ใกล้หมด</Badge> : null}
            {!part.isActive ? <Badge tone="neutral">ปิดใช้งาน</Badge> : null}
          </span>
        }
        description={`${part.partNumber} · ${formatMoney(part.unitCost)}/${part.unit}${part.reorderLevel !== null ? ` · จุดสั่งซื้อ ${formatNumber(part.reorderLevel)} ${part.unit}` : ""}`}
        actions={
          <ModalForm action={recordStockMovement} triggerLabel="รับเข้า / เบิก / ตรวจนับ" triggerIcon={<ArrowLeftRight />} title={`ความเคลื่อนไหวสต็อก · ${part.name}`} icon={<ArrowLeftRight />}>
            <StockMovementFields partId={part.id} unit={part.unit} stockQuantity={toNumber(part.stockQuantity)} />
          </ModalForm>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="คงเหลือ" value={`${formatNumber(part.stockQuantity)} ${part.unit}`} hint={`มูลค่า ${formatMoney(toNumber(part.stockQuantity) * toNumber(part.unitCost))}`} icon={<Package />} accent={isLow ? "danger" : "primary"} />
        <StatCard label="รับเข้า 30 วัน" value={`${formatNumber(in30)} ${part.unit}`} icon={<PackagePlus />} accent="success" delay={60} />
        <StatCard label="ใช้ไป 30 วัน" value={`${formatNumber(Math.max(out30, 0))} ${part.unit}`} hint="เบิกออกหักที่คืนเข้าคลัง" icon={<PackageMinus />} accent="warning" delay={120} />
      </div>

      <Card className="animate-fade-up overflow-hidden">
        <CardHeader
          icon={<History />}
          title="ประวัติความเคลื่อนไหว"
          description={movements.length === LEDGER_LIMIT ? `แสดง ${LEDGER_LIMIT} รายการล่าสุด` : "ทุกการรับเข้า เบิก คืน และปรับยอด"}
        />
        {movements.length === 0 ? (
          <EmptyState icon={<History />} title="ยังไม่มีความเคลื่อนไหว" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>วันที่</Th>
                <Th>ประเภท</Th>
                <Th className="text-right">จำนวน</Th>
                <Th className="text-right">คงเหลือ</Th>
                <Th className="text-right">ราคา/หน่วย</Th>
                <Th>อ้างอิง / หมายเหตุ</Th>
                <Th>ผู้ทำรายการ</Th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => {
                const q = toNumber(m.quantity);
                return (
                  <Tr key={m.id}>
                    <Td className="whitespace-nowrap text-sm tabular-nums">{formatDateTime(m.createdAt)}</Td>
                    <Td><LabelBadge entry={stockMovementType[m.type]} /></Td>
                    <Td className={cn("text-right font-semibold tabular-nums", q > 0 ? "text-success" : "text-danger")}>
                      {q > 0 ? "+" : ""}{formatNumber(q)}
                    </Td>
                    <Td className="text-right tabular-nums">{formatNumber(m.balanceAfter)}</Td>
                    <Td className="text-right tabular-nums text-muted">{m.unitCost !== null ? formatMoney(m.unitCost) : "—"}</Td>
                    <Td className="max-w-md text-sm">
                      {m.workOrder ? (
                        <Link href={`/work-orders/${m.workOrder.id}`} className="font-mono text-xs text-primary hover:underline">{m.workOrder.code}</Link>
                      ) : null}
                      {m.reference ? <span className="font-mono text-xs">{m.workOrder ? " · " : ""}{m.reference}</span> : null}
                      {m.note ? <p className="text-muted">{m.note}</p> : null}
                    </Td>
                    <Td className="text-sm text-muted">{m.createdBy?.name ?? "—"}</Td>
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
