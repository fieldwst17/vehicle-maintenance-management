import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Car, Gauge, UserRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { NewVehicleButton } from "@/components/forms/vehicle-form";
import { LabelBadge } from "@/components/ui/badge";
import { ButtonFallback } from "@/components/ui/button-fallback";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, Skeleton, Toolbar } from "@/components/ui/data";
import { ClearFilters, FilterSelect, SearchInput } from "@/components/ui/filters";
import { formatKm } from "@/lib/format";
import { contains, getEnumParam, getParam, getSearchQuery } from "@/lib/search";
import { OPEN_WORK_ORDER_STATUSES, fuelType, vehicleStatus, vehicleType } from "@/lib/labels";
import type { FuelType, VehicleStatus, VehicleType } from "@/generated/prisma/enums";

export const metadata = { title: "ยานพาหนะ" };

export default function VehiclesPage({ searchParams }: PageProps<"/vehicles">) {
  return (
    <>
      <PageHeader
        icon={<Car />}
        title="ยานพาหนะ"
        description="รายการรถทั้งหมด พร้อมสถานะและเลขไมล์ล่าสุด"
        actions={
          <Suspense fallback={<ButtonFallback label="เพิ่มรถ" />}>
            <NewVehicleButton />
          </Suspense>
        }
      />
      <Suspense fallback={<GridSkeleton />}>
        <VehicleGrid searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function GridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-48 rounded-2xl" />
      ))}
    </div>
  );
}

/** Mileage filter choices: from `min` km (inclusive) up to `max` km (exclusive) */
const MILEAGE_RANGES = {
  "0-50k": { label: "ต่ำกว่า 50,000 กม.", min: 0, max: 50_000 },
  "50k-100k": { label: "50,000 – 100,000 กม.", min: 50_000, max: 100_000 },
  "100k-200k": { label: "100,000 – 200,000 กม.", min: 100_000, max: 200_000 },
  "200k-": { label: "200,000 กม. ขึ้นไป", min: 200_000, max: undefined },
} as const;
type MileageRange = keyof typeof MILEAGE_RANGES;

const OPEN_JOBS = { open: "มีงานที่เปิดอยู่", none: "ไม่มีงานที่เปิดอยู่" } as const;

async function VehicleGrid({
  searchParams,
}: {
  searchParams: PageProps<"/vehicles">["searchParams"];
}) {
  await connection();
  const sp = await searchParams;
  const q = getSearchQuery(sp);
  const status = getEnumParam<VehicleStatus>(sp, "status", vehicleStatus);
  const type = getEnumParam<VehicleType>(sp, "type", vehicleType);
  const fuel = getEnumParam<FuelType>(sp, "fuel", fuelType);
  const provinceParam = getParam(sp, "province");
  const mileage = getEnumParam<MileageRange>(sp, "mileage", MILEAGE_RANGES);
  const jobs = getEnumParam<keyof typeof OPEN_JOBS>(sp, "jobs", OPEN_JOBS);

  // Provinces that actually have vehicles (with counts) for the province dropdown
  const provinceRows = await prisma.vehicle.groupBy({ by: ["plateProvince"], _count: true });
  const provinces = provinceRows.map((r) => ({ name: r.plateProvince, count: r._count })).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const province = provinces.some((p) => p.name === provinceParam) ? provinceParam : undefined;

  const filtered = Boolean(q || status || type || fuel || province || mileage || jobs);
  const range = mileage ? MILEAGE_RANGES[mileage] : undefined;
  const openJobs = { status: { in: [...OPEN_WORK_ORDER_STATUSES] } };

  // Everything except status: the status dropdown counts within the other filters
  const where = {
    ...(q
      ? {
          OR: ["plateNumber", "brand", "model", "vin"].map((f) => ({
            [f]: contains(q),
          })),
        }
      : {}),
    ...(type ? { type } : {}),
    ...(fuel ? { fuelType: fuel } : {}),
    ...(province ? { plateProvince: province } : {}),
    ...(range ? { currentOdometerKm: { gte: range.min, ...(range.max !== undefined ? { lt: range.max } : {}) } } : {}),
    ...(jobs === "open" ? { workOrders: { some: openJobs } } : jobs === "none" ? { workOrders: { none: openJobs } } : {}),
  };

  const [vehicles, counts] = await Promise.all([
    prisma.vehicle.findMany({
      where: { ...where, ...(status ? { status } : {}) },
      orderBy: { createdAt: "desc" },
      include: {
        assignedDriver: { select: { name: true } },
        _count: {
          select: {
            workOrders: { where: openJobs },
          },
        },
      },
    }),
    prisma.vehicle.groupBy({ by: ["status"], where, _count: true }),
  ]);
  const countOf = (s?: VehicleStatus) =>
    s
      ? (counts.find((c) => c.status === s)?._count ?? 0)
      : counts.reduce((a, c) => a + c._count, 0);

  return (
    <>
      <Toolbar search={<SearchInput placeholder="ค้นหาทะเบียน ยี่ห้อ รุ่น…" />}>
        <FilterSelect
          param="status"
          label="สถานะ"
          allLabel={`ทั้งหมด (${countOf()})`}
          options={(Object.keys(vehicleStatus) as VehicleStatus[]).map((s) => ({
            value: s,
            label: vehicleStatus[s].label,
            count: countOf(s),
          }))}
        />
        <FilterSelect
          param="type"
          label="ประเภทรถ"
          options={(Object.keys(vehicleType) as VehicleType[]).map((t) => ({ value: t, label: vehicleType[t].label }))}
        />
        <FilterSelect
          param="fuel"
          label="เชื้อเพลิง"
          options={(Object.keys(fuelType) as FuelType[]).map((f) => ({ value: f, label: fuelType[f].label }))}
        />
        <FilterSelect
          param="province"
          label="จังหวัด"
          options={provinces.map((p) => ({ value: p.name, label: p.name, count: p.count }))}
        />
        <FilterSelect
          param="mileage"
          label="เลขไมล์"
          options={(Object.keys(MILEAGE_RANGES) as MileageRange[]).map((k) => ({ value: k, label: MILEAGE_RANGES[k].label }))}
        />
        <FilterSelect
          param="jobs"
          label="งานที่เปิดอยู่"
          options={(Object.keys(OPEN_JOBS) as (keyof typeof OPEN_JOBS)[]).map((k) => ({ value: k, label: OPEN_JOBS[k] }))}
        />
        <ClearFilters params={["status", "type", "fuel", "province", "mileage", "jobs"]} />
      </Toolbar>

      {vehicles.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Car />}
            title={
              filtered ? "ไม่พบรถที่ตรงกับเงื่อนไข" : "ยังไม่มีรถในระบบ"
            }
            description={
              filtered
                ? "ลองเปลี่ยนคำค้นหาหรือตัวกรอง"
                : "เริ่มต้นด้วยการเพิ่มรถคันแรกของคุณ"
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((v, i) => (
            <Link
              key={v.id}
              href={`/vehicles/${v.id}`}
              style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
              className="group relative overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-soft transition-all duration-300 animate-fade-up hover:-translate-y-1 hover:border-primary/30 hover:shadow-lift"
            >
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {/* License-plate style */}
                  <div className="inline-flex flex-col items-center rounded-lg border-2 border-fg/80 bg-white px-3 py-0.5 text-black shadow-sm">
                    <span className="text-lg font-bold leading-tight tracking-wide">
                      {v.plateNumber}
                    </span>
                    <span className="text-[10px] leading-tight">
                      {v.plateProvince}
                    </span>
                  </div>
                  <p className="mt-3 truncate font-semibold group-hover:text-primary">
                    {v.brand} {v.model}
                  </p>
                  <p className="text-xs text-muted">
                    {vehicleType[v.type].label} · {fuelType[v.fuelType].label}
                    {v.year ? ` · ${v.year}` : ""}
                  </p>
                </div>
                <LabelBadge
                  entry={vehicleStatus[v.status]}
                  pulse={v.status === "IN_MAINTENANCE"}
                />
              </div>
              <div className="relative mt-5 flex items-center justify-between border-t border-border pt-4 text-sm">
                <div className="flex items-center gap-4 text-muted">
                  <span className="flex items-center gap-1.5">
                    <Gauge className="size-4" />
                    {formatKm(v.currentOdometerKm)}
                  </span>
                  {v.assignedDriver ? (
                    <span className="flex min-w-0 items-center gap-1.5">
                      <UserRound className="size-4 shrink-0" />
                      <span className="truncate">{v.assignedDriver.name}</span>
                    </span>
                  ) : null}
                </div>
                <span className="flex items-center gap-1 text-xs font-medium text-primary">
                  {v._count.workOrders ? `${v._count.workOrders} งานเปิด` : ""}
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
