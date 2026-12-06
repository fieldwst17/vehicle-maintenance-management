import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, ClipboardList } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { NewWorkOrderButton } from "@/components/forms/work-order-form";
import { LabelBadge } from "@/components/ui/badge";
import { ButtonFallback } from "@/components/ui/button-fallback";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, Table, TableSkeleton, Td, Th, Tr, Toolbar } from "@/components/ui/data";
import { ClearFilters, FilterSelect, SearchInput } from "@/components/ui/filters";
import { formatDate, formatMoney } from "@/lib/format";
import { contains, getEnumParam, getParam, getSearchQuery } from "@/lib/search";
import { OPEN_WORK_ORDER_STATUSES, approvalStatus, priority, workOrderStatus, workOrderType } from "@/lib/labels";
import type { Priority, WorkOrderStatus, WorkOrderType } from "@/generated/prisma/enums";

export const metadata = { title: "ใบสั่งงานซ่อม" };

export default function WorkOrdersPage({ searchParams }: PageProps<"/work-orders">) {
  return (
    <>
      <PageHeader
        icon={<ClipboardList />}
        title="ใบสั่งงานซ่อม"
        description="ติดตามงานซ่อมตั้งแต่แจ้งปัญหาจนปิดงาน"
        actions={
          <Suspense fallback={<ButtonFallback label="สร้างใบสั่งงาน" />}>
            <NewWorkOrderButton />
          </Suspense>
        }
      />
      <Suspense fallback={<Card><TableSkeleton rows={8} /></Card>}>
        <WorkOrderTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function WorkOrderTable({ searchParams }: { searchParams: PageProps<"/work-orders">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const q = getSearchQuery(sp);
  // status = one WorkOrderStatus, or "OPEN" for every status still open (the dashboard card links here)
  const openOnly = sp.status === "OPEN";
  const status = getEnumParam<WorkOrderStatus>(sp, "status", workOrderStatus);
  const statusWhere = openOnly ? { status: { in: [...OPEN_WORK_ORDER_STATUSES] } } : status ? { status } : {};
  const prio = getEnumParam<Priority>(sp, "priority", priority);
  const type = getEnumParam<WorkOrderType>(sp, "type", workOrderType);
  const providerParam = getParam(sp, "provider");
  const providerId = /^[0-9a-f-]{36}$/i.test(providerParam) ? providerParam : undefined; // ids are UUIDs; anything else is ignored
  const filtered = Boolean(q || status || openOnly || prio || type || providerId);

  // Everything except status: the status dropdown counts within the other filters
  const where = {
    ...(q
      ? {
          OR: [
            { code: contains(q) },
            { title: contains(q) },
            { vehicle: { plateNumber: contains(q) } },
          ],
        }
      : {}),
    ...(prio ? { priority: prio } : {}),
    ...(type ? { type } : {}),
    ...(providerId ? { providerId } : {}),
  };

  const [orders, counts, providers] = await Promise.all([
    prisma.workOrder.findMany({
      where: { ...where, ...statusWhere },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { vehicle: { select: { plateNumber: true, brand: true, model: true } }, provider: { select: { name: true } } },
    }),
    prisma.workOrder.groupBy({ by: ["status"], where, _count: true }),
    prisma.serviceProvider.findMany({ select: { id: true, name: true }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
  ]);
  const countOf = (s?: WorkOrderStatus) => (s ? counts.find((c) => c.status === s)?._count ?? 0 : counts.reduce((a, c) => a + c._count, 0));
  const openCount = OPEN_WORK_ORDER_STATUSES.reduce((a, s) => a + countOf(s), 0);

  return (
    <>
      <Toolbar search={<SearchInput placeholder="ค้นหาเลขที่ หัวข้อ ทะเบียน…" />}>
        <FilterSelect
          param="status"
          label="สถานะ"
          allLabel={`ทั้งหมด (${countOf()})`}
          options={[
            { value: "OPEN", label: "ยังเปิดอยู่", count: openCount },
            ...(Object.keys(workOrderStatus) as WorkOrderStatus[]).map((s) => ({ value: s, label: workOrderStatus[s].label, count: countOf(s) })),
          ]}
        />
        <FilterSelect
          param="priority"
          label="ความเร่งด่วน"
          options={(Object.keys(priority) as Priority[]).map((p) => ({ value: p, label: priority[p].label }))}
        />
        <FilterSelect
          param="type"
          label="ประเภทงาน"
          options={(Object.keys(workOrderType) as WorkOrderType[]).map((t) => ({ value: t, label: workOrderType[t].label }))}
        />
        {providers.length > 0 ? (
          <FilterSelect param="provider" label="อู่ / ศูนย์บริการ" options={providers.map((p) => ({ value: p.id, label: p.name }))} />
        ) : null}
        <ClearFilters params={["status", "priority", "type", "provider"]} />
      </Toolbar>
      <Card className="animate-fade-up overflow-hidden">
        {orders.length === 0 ? (
          <EmptyState icon={<ClipboardList />} title={filtered ? "ไม่พบใบสั่งงานที่ตรงกับเงื่อนไข" : "ยังไม่มีใบสั่งงาน"} description={filtered ? "ลองเปลี่ยนคำค้นหาหรือตัวกรอง" : "กดปุ่ม สร้างใบสั่งงาน เพื่อเริ่มต้น"} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>เลขที่</Th><Th>งาน</Th><Th>รถ</Th><Th>ประเภท</Th><Th>ความเร่งด่วน</Th><Th>สถานะ</Th><Th className="text-right">ค่าใช้จ่าย</Th><Th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <Tr key={o.id} className="group">
                  <Td className="whitespace-nowrap font-mono text-xs text-muted">{o.code}</Td>
                  <Td className="min-w-56">
                    <Link href={`/work-orders/${o.id}`} className="font-medium transition-colors hover:text-primary">{o.title}</Link>
                    <p className="text-xs text-muted">{formatDate(o.scheduledAt ?? o.createdAt)}{o.provider ? ` · ${o.provider.name}` : ""}</p>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <p className="font-medium">{o.vehicle.plateNumber}</p>
                    <p className="text-xs text-muted">{o.vehicle.brand} {o.vehicle.model}</p>
                  </Td>
                  <Td><LabelBadge entry={workOrderType[o.type]} dot={false} /></Td>
                  <Td><LabelBadge entry={priority[o.priority]} pulse={o.priority === "CRITICAL"} /></Td>
                  <Td>
                    <div className="flex flex-col items-start gap-1">
                      <LabelBadge entry={workOrderStatus[o.status]} pulse={o.status === "IN_PROGRESS"} />
                      {o.approvalStatus ? <LabelBadge entry={approvalStatus[o.approvalStatus]} dot={false} /> : null}
                    </div>
                  </Td>
                  <Td className="text-right font-medium tabular-nums">{formatMoney(o.totalCost)}</Td>
                  <Td>
                    <Link href={`/work-orders/${o.id}`} aria-label="ดูรายละเอียด" className="grid size-8 place-items-center rounded-lg text-muted transition-all group-hover:bg-primary-soft group-hover:text-primary">
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
