import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";

/**
 * สร้าง / ลบ ข้อมูลทดสอบทั้งระบบ
 *
 *   npm run db:test:seed    ลบข้อมูลทดสอบเดิม (ถ้ามี) แล้วสร้างใหม่
 *   npm run db:test:clean   ลบข้อมูลทดสอบอย่างเดียว
 *
 * ข้อมูลทดสอบทุกแถวมีเครื่องหมายกำกับ การลบจะแตะเฉพาะแถวที่มีเครื่องหมายนี้ ข้อมูลจริงไม่ถูกลบ:
 *   users              email ลงท้าย @test.local
 *   vehicles           notes ขึ้นต้น [TEST]   (ใบสั่งงาน/เอกสาร/แผน/เลขไมล์ของรถคันนี้ถูกลบตามไปด้วย)
 *   service_providers  name ขึ้นต้น [TEST]
 *   parts              partNumber ขึ้นต้น TEST-   (รวม stock_movements ของอะไหล่นั้น)
 *   work_orders        code ขึ้นต้น TST-  (ไม่ใช้ WO- เพื่อไม่ให้เลขรันของใบสั่งงานจริงกระโดด)
 *
 * ไม่ลบ service_types (catalog กลาง มาจาก npm run db:seed) และ app_settings
 * ไม่ยอมรันเมื่อ NODE_ENV=production เว้นแต่ใส่ --force
 */

const MARK = "[TEST]";
const EMAIL_DOMAIN = "@test.local";
const PART_PREFIX = "TEST-";
const WO_PREFIX = "TST-";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!,
  }),
});

// ───────────────────────────── helpers ─────────────────────────────

const DAY = 86_400_000;
const now = new Date();
const daysAgo = (n: number, hour = 9) => {
  const d = new Date(now.getTime() - n * DAY);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const daysFromNow = (n: number) => daysAgo(-n);
const monthsAgo = (n: number) => {
  const d = new Date(now);
  d.setMonth(d.getMonth() - n);
  return d;
};

// ───────────────────────────── clean ─────────────────────────────

async function clean() {
  const [users, vehicles, providers, parts] = await Promise.all([
    prisma.user.findMany({
      where: { email: { endsWith: EMAIL_DOMAIN } },
      select: { id: true },
    }),
    prisma.vehicle.findMany({
      where: { notes: { startsWith: MARK } },
      select: { id: true },
    }),
    prisma.serviceProvider.findMany({
      where: { name: { startsWith: MARK } },
      select: { id: true },
    }),
    prisma.part.findMany({
      where: { partNumber: { startsWith: PART_PREFIX } },
      select: { id: true },
    }),
  ]);
  const vehicleIds = vehicles.map((v) => v.id);
  const partIds = parts.map((p) => p.id);

  const counts = await prisma.$transaction(
    async (tx) => {
      // ใบสั่งงานของรถทดสอบ (รวมที่สร้างจากหน้าเว็บ) ต้องลบก่อนรถ เพราะ FK เป็น Restrict
      const workOrders = await tx.workOrder.findMany({
        where: {
          OR: [
            { code: { startsWith: WO_PREFIX } },
            { vehicleId: { in: vehicleIds } },
          ],
        },
        select: { id: true },
      });
      const workOrderIds = workOrders.map((w) => w.id);

      // ความเคลื่อนไหวของอะไหล่ทดสอบ ลบทั้งหมด (part FK เป็น Restrict)
      // ความเคลื่อนไหวของอะไหล่จริงที่ผูกกับใบสั่งงานทดสอบ เก็บไว้ (workOrderId จะเป็น null) เพื่อให้ยอดสต็อกจริงยังตรงกับ ledger
      const stockMovements = await tx.stockMovement.deleteMany({
        where: { partId: { in: partIds } },
      });
      const wo = await tx.workOrder.deleteMany({
        where: { id: { in: workOrderIds } },
      }); // items ลบตาม (Cascade)
      const v = await tx.vehicle.deleteMany({
        where: { id: { in: vehicleIds } },
      }); // odometer/documents/plans ลบตาม (Cascade)
      const p = await tx.part.deleteMany({ where: { id: { in: partIds } } });
      const sp = await tx.serviceProvider.deleteMany({
        where: { id: { in: providers.map((x) => x.id) } },
      });
      const u = await tx.user.deleteMany({
        where: { id: { in: users.map((x) => x.id) } },
      });
      return {
        workOrders: wo.count,
        stockMovements: stockMovements.count,
        vehicles: v.count,
        parts: p.count,
        providers: sp.count,
        users: u.count,
      };
    },
    { timeout: 60_000 },
  );

  console.log("ลบข้อมูลทดสอบแล้ว:", counts);
}

// ───────────────────────────── seed ─────────────────────────────

async function seed() {
  const serviceTypes = await prisma.serviceType.findMany({
    select: { id: true, code: true, name: true },
  });
  const st = Object.fromEntries(serviceTypes.map((s) => [s.code, s]));
  for (const code of [
    "OIL_CHANGE",
    "OIL_FILTER",
    "AIR_FILTER",
    "BRAKE_PADS",
    "TIRE_ROTATION",
    "BATTERY",
    "GENERAL_CHECK",
    "COOLANT",
  ]) {
    if (!st[code])
      throw new Error(`ไม่พบ service type "${code}": รัน npm run db:seed ก่อน`);
  }

  // ── users ──
  const userData = [
    {
      key: "admin",
      email: `admin${EMAIL_DOMAIN}`,
      name: "ทดสอบ ผู้ดูแลระบบ",
      role: "ADMIN",
    },
    {
      key: "manager",
      email: `manager${EMAIL_DOMAIN}`,
      name: "ทดสอบ หัวหน้ายานพาหนะ",
      role: "MANAGER",
    },
    {
      key: "tech1",
      email: `tech1${EMAIL_DOMAIN}`,
      name: "ทดสอบ ช่างสมชาย",
      role: "TECHNICIAN",
    },
    {
      key: "tech2",
      email: `tech2${EMAIL_DOMAIN}`,
      name: "ทดสอบ ช่างวิชัย",
      role: "TECHNICIAN",
    },
    {
      key: "driver1",
      email: `driver1${EMAIL_DOMAIN}`,
      name: "ทดสอบ คนขับสมศักดิ์",
      role: "DRIVER",
    },
    {
      key: "driver2",
      email: `driver2${EMAIL_DOMAIN}`,
      name: "ทดสอบ คนขับประยุทธ",
      role: "DRIVER",
    },
    {
      key: "driver3",
      email: `driver3${EMAIL_DOMAIN}`,
      name: "ทดสอบ คนขับมานะ",
      role: "DRIVER",
    },
  ] as const;
  const users: Record<string, string> = {};
  for (const { key, ...u } of userData) {
    users[key] = (
      await prisma.user.create({ data: { ...u, phone: "0800000000" } })
    ).id;
  }

  // ── service providers ──
  const providerData = [
    { key: "internal", name: `${MARK} อู่ภายในบริษัท`, isInternal: true },
    {
      key: "dealer",
      name: `${MARK} ศูนย์บริการโตโยต้า สาขาทดสอบ`,
      contactName: "คุณทดสอบ",
      phone: "021234567",
      taxId: "0105500000001",
    },
    {
      key: "tire",
      name: `${MARK} ร้านยางทดสอบ`,
      phone: "029876543",
      taxId: "0105500000002",
    },
    {
      key: "garage",
      name: `${MARK} อู่ซ่อมรถทดสอบ`,
      phone: "025555555",
      taxId: "0105500000003",
    },
  ];
  const providers: Record<string, string> = {};
  for (const { key, ...p } of providerData)
    providers[key] = (await prisma.serviceProvider.create({ data: p })).id;

  // ── vehicles ──
  const vehicleData = [
    {
      key: "v1",
      plateNumber: "ทส 1001",
      brand: "Toyota",
      model: "Hilux Revo",
      year: 2022,
      type: "PICKUP",
      fuelType: "DIESEL",
      km: 58_200,
      driver: "driver1",
    },
    {
      key: "v2",
      plateNumber: "ทส 1002",
      brand: "Toyota",
      model: "Commuter",
      year: 2021,
      type: "VAN",
      fuelType: "DIESEL",
      km: 121_500,
      driver: "driver2",
    },
    {
      key: "v3",
      plateNumber: "ทส 1003",
      brand: "Honda",
      model: "City",
      year: 2023,
      type: "CAR",
      fuelType: "GASOLINE",
      km: 24_800,
      driver: "driver3",
    },
    {
      key: "v4",
      plateNumber: "ทส 1004",
      brand: "Isuzu",
      model: "FRR 210",
      year: 2019,
      type: "TRUCK",
      fuelType: "DIESEL",
      km: 245_000,
      status: "IN_MAINTENANCE",
    },
    {
      key: "v5",
      plateNumber: "ทส 1005",
      brand: "Isuzu",
      model: "D-Max",
      year: 2020,
      type: "PICKUP",
      fuelType: "DIESEL",
      km: 98_700,
    },
    {
      key: "v6",
      plateNumber: "ทส 1006",
      brand: "BYD",
      model: "Atto 3",
      year: 2024,
      type: "CAR",
      fuelType: "ELECTRIC",
      km: 15_300,
    },
    {
      key: "v7",
      plateNumber: "ทส 1007",
      brand: "Honda",
      model: "Wave 110i",
      year: 2021,
      type: "MOTORCYCLE",
      fuelType: "GASOLINE",
      km: 32_100,
      status: "INACTIVE",
    },
    {
      key: "v8",
      plateNumber: "ทส 1008",
      brand: "Nissan",
      model: "Urvan",
      year: 2014,
      type: "VAN",
      fuelType: "NGV",
      km: 410_000,
      status: "RETIRED",
    },
  ] as const;
  const vehicles: Record<string, { id: string; km: number }> = {};
  for (const [i, v] of vehicleData.entries()) {
    const created = await prisma.vehicle.create({
      data: {
        plateNumber: v.plateNumber,
        plateProvince: "กรุงเทพมหานคร",
        vin: `TESTVIN${String(i + 1).padStart(10, "0")}`,
        engineNumber: `TESTENG${i + 1}`,
        brand: v.brand,
        model: v.model,
        year: v.year,
        color: ["ขาว", "เทา", "ดำ", "เงิน"][i % 4],
        type: v.type,
        fuelType: v.fuelType,
        status: "status" in v ? v.status : "ACTIVE",
        currentOdometerKm: v.km,
        purchaseDate: new Date(`${v.year}-03-01`),
        notes: `${MARK} ข้อมูลทดสอบ`,
        assignedDriverId: "driver" in v ? users[v.driver] : null,
      },
    });
    vehicles[v.key] = { id: created.id, km: v.km };

    // เลขไมล์ย้อนหลัง 6 เดือน (เดือนละครั้ง)
    await prisma.odometerReading.createMany({
      data: [6, 5, 4, 3, 2, 1, 0].map((m) => ({
        vehicleId: created.id,
        readingKm: Math.max(0, v.km - m * 1_800),
        source: m === 0 ? "MANUAL" : "GPS",
        recordedAt: monthsAgo(m),
        recordedById: m === 0 && "driver" in v ? users[v.driver] : null,
      })),
    });
  }

  // ── vehicle documents: มีทั้งหมดอายุแล้ว ใกล้หมด และยังอีกนาน ──
  const docs: Prisma.VehicleDocumentCreateManyInput[] = [];
  const expiryOffsets = [-10, 5, 20, 45, 120, 200, 300, 365]; // วัน นับจากวันนี้
  Object.values(vehicles).forEach(({ id }, i) => {
    const exp = expiryOffsets[i];
    docs.push(
      {
        vehicleId: id,
        type: "ANNUAL_TAX",
        documentNumber: `TAX-T${i + 1}`,
        provider: "กรมการขนส่งทางบก",
        issueDate: daysFromNow(exp - 365),
        expiryDate: daysFromNow(exp),
        cost: 1_800,
      },
      {
        vehicleId: id,
        type: "COMPULSORY_INSURANCE",
        documentNumber: `PRB-T${i + 1}`,
        provider: "บริษัทประกันทดสอบ",
        issueDate: daysFromNow(exp - 365),
        expiryDate: daysFromNow(exp),
        cost: 645,
      },
      {
        vehicleId: id,
        type: "VOLUNTARY_INSURANCE",
        documentNumber: `INS-T${i + 1}`,
        provider: "บริษัทประกันทดสอบ",
        issueDate: daysFromNow(expiryOffsets[(i + 3) % 8] - 365),
        expiryDate: daysFromNow(expiryOffsets[(i + 3) % 8]),
        cost: 18_500,
      },
    );
  });
  await prisma.vehicleDocument.createMany({ data: docs });

  // ── maintenance plans: บางแผนเลยกำหนดแล้ว บางแผนใกล้ถึง ──
  const plans: Record<string, string> = {};
  const planDefs = [
    {
      v: "v1",
      s: "OIL_CHANGE",
      lastKm: 50_000,
      lastMonths: 5,
      km: 10_000,
      months: 6,
    }, // ใกล้ถึง
    {
      v: "v2",
      s: "OIL_CHANGE",
      lastKm: 110_000,
      lastMonths: 7,
      km: 10_000,
      months: 6,
    }, // เลยกำหนด
    {
      v: "v2",
      s: "BRAKE_PADS",
      lastKm: 85_000,
      lastMonths: 14,
      km: 40_000,
      months: null,
    }, // ใกล้ถึง (km)
    {
      v: "v3",
      s: "OIL_CHANGE",
      lastKm: 20_000,
      lastMonths: 2,
      km: 10_000,
      months: 6,
    },
    {
      v: "v4",
      s: "GENERAL_CHECK",
      lastKm: 230_000,
      lastMonths: 8,
      km: 10_000,
      months: 6,
    }, // เลยกำหนด
    {
      v: "v5",
      s: "TIRE_ROTATION",
      lastKm: 90_000,
      lastMonths: 3,
      km: 10_000,
      months: null,
    },
    {
      v: "v5",
      s: "COOLANT",
      lastKm: 60_000,
      lastMonths: 20,
      km: 40_000,
      months: 24,
    },
    {
      v: "v6",
      s: "GENERAL_CHECK",
      lastKm: 10_000,
      lastMonths: 4,
      km: 10_000,
      months: 6,
    },
    {
      v: "v6",
      s: "BATTERY",
      lastKm: null,
      lastMonths: 23,
      km: null,
      months: 24,
    }, // ใกล้ถึง (เดือน)
  ] as const;
  for (const p of planDefs) {
    const lastAt = monthsAgo(p.lastMonths);
    const nextAt = p.months
      ? new Date(new Date(lastAt).setMonth(lastAt.getMonth() + p.months))
      : null;
    const plan = await prisma.maintenancePlan.create({
      data: {
        vehicleId: vehicles[p.v].id,
        serviceTypeId: st[p.s].id,
        intervalKm: p.km,
        intervalMonths: p.months,
        lastServiceAt: lastAt,
        lastServiceKm: p.lastKm,
        nextDueAt: nextAt,
        nextDueKm: p.lastKm != null && p.km ? p.lastKm + p.km : null,
      },
    });
    plans[`${p.v}:${p.s}`] = plan.id;
  }

  // ── parts + stock ledger (ยอด stockQuantity = ผลรวม quantity ใน ledger เสมอ) ──
  const partDefs = [
    {
      key: "oil",
      partNumber: "TEST-OIL-5W30",
      name: "น้ำมันเครื่อง 5W-30",
      unit: "ลิตร",
      unitCost: 220,
      opening: 40,
      reorder: 20,
    },
    {
      key: "oilDiesel",
      partNumber: "TEST-OIL-15W40",
      name: "น้ำมันเครื่องดีเซล 15W-40",
      unit: "ลิตร",
      unitCost: 180,
      opening: 30,
      reorder: 20,
    },
    {
      key: "oilFilter",
      partNumber: "TEST-FLT-OIL",
      name: "ไส้กรองน้ำมันเครื่อง",
      unit: "ชิ้น",
      unitCost: 250,
      opening: 10,
      reorder: 5,
    },
    {
      key: "airFilter",
      partNumber: "TEST-FLT-AIR",
      name: "ไส้กรองอากาศ",
      unit: "ชิ้น",
      unitCost: 450,
      opening: 6,
      reorder: 3,
    },
    {
      key: "brakePad",
      partNumber: "TEST-BRK-PAD",
      name: "ผ้าเบรกหน้า",
      unit: "ชุด",
      unitCost: 1_200,
      opening: 4,
      reorder: 2,
    },
    {
      key: "battery",
      partNumber: "TEST-BAT-70",
      name: "แบตเตอรี่ 70Ah",
      unit: "ลูก",
      unitCost: 3_200,
      opening: 2,
      reorder: 1,
    },
    {
      key: "coolant",
      partNumber: "TEST-CLT-1L",
      name: "น้ำยาหล่อเย็น",
      unit: "ลิตร",
      unitCost: 150,
      opening: 8,
      reorder: 10,
    }, // ต่ำกว่าจุดสั่งซื้อ
    {
      key: "wiper",
      partNumber: "TEST-WPR-22",
      name: "ใบปัดน้ำฝน 22 นิ้ว",
      unit: "คู่",
      unitCost: 350,
      opening: 0,
      reorder: 2,
    }, // หมด
    {
      key: "bulb",
      partNumber: "TEST-BLB-H4",
      name: "หลอดไฟหน้า H4",
      unit: "ดวง",
      unitCost: 180,
      opening: 12,
      reorder: null,
    },
  ];
  const parts: Record<
    string,
    { id: string; name: string; unit: string; unitCost: number }
  > = {};
  const balance: Record<string, number> = {};
  const movements: (Prisma.StockMovementCreateManyInput & {
    key: string;
    createdAt: Date;
  })[] = [];
  let tick = 0; // แยก createdAt ของรายการที่เวลาเดียวกัน ให้เรียงลำดับแน่นอน
  // เก็บไว้ก่อน แล้วค่อยคำนวณ balanceAfter ตามลำดับเวลาจริงตอนท้าย
  const move = (
    key: string,
    type: Prisma.StockMovementCreateManyInput["type"],
    quantity: number,
    at: Date,
    extra: Partial<Prisma.StockMovementCreateManyInput> = {},
  ) => {
    movements.push({
      key,
      partId: parts[key].id,
      type,
      quantity,
      balanceAfter: 0,
      unitCost:
        type === "OUT" || type === "RETURN"
          ? parts[key].unitCost
          : (extra.unitCost ?? null),
      ...extra,
      createdAt: new Date(at.getTime() + tick++ * 1000),
    });
  };

  for (const p of partDefs) {
    const created = await prisma.part.create({
      data: {
        partNumber: p.partNumber,
        name: p.name,
        unit: p.unit,
        unitCost: p.unitCost,
        reorderLevel: p.reorder,
        stockQuantity: 0,
      },
    });
    parts[p.key] = {
      id: created.id,
      name: p.name,
      unit: p.unit,
      unitCost: p.unitCost,
    };
    if (p.opening > 0)
      move(p.key, "OPENING", p.opening, daysAgo(180), {
        note: "ยอดยกมา (ข้อมูลทดสอบ)",
        createdById: users.admin,
      });
  }
  move("oil", "IN", 20, daysAgo(90), {
    unitCost: 215,
    reference: "PO-TEST-001",
    note: "รับเข้าจากผู้ขาย",
    createdById: users.manager,
  });
  move("oilFilter", "IN", 10, daysAgo(90), {
    unitCost: 240,
    reference: "PO-TEST-001",
    createdById: users.manager,
  });
  move("brakePad", "IN", 2, daysAgo(40), {
    unitCost: 1_150,
    reference: "PO-TEST-002",
    createdById: users.manager,
  });
  move("bulb", "ADJUSTMENT", -2, daysAgo(30), {
    note: "ตรวจนับสต็อก: ชำรุด 2 ดวง",
    createdById: users.admin,
  });
  move("airFilter", "OUT", -1, daysAgo(25), {
    note: "เบิกใช้นอกใบสั่งงาน",
    createdById: users.tech1,
  });

  // ── work orders ──
  type Line = {
    itemType: "LABOR" | "PART" | "OTHER";
    description?: string;
    part?: string;
    service?: string;
    quantity?: number;
    unitCost?: number;
  };
  type WoDef = {
    v: string;
    type: "PREVENTIVE" | "CORRECTIVE" | "INSPECTION" | "ACCIDENT";
    status:
      | "DRAFT"
      | "SCHEDULED"
      | "IN_PROGRESS"
      | "ON_HOLD"
      | "COMPLETED"
      | "CANCELLED";
    priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    title: string;
    description?: string;
    mode?: "IN_HOUSE" | "EXTERNAL";
    provider?: string;
    plan?: string;
    created: number; // วันที่แล้ว
    completedAfter?: number; // วันหลังจาก created
    approval?: "PENDING" | "APPROVED" | "REJECTED";
    approvedAfter?: number; // วันหลังจาก completed
    invoice?: boolean;
    lines: Line[];
  };
  const woDefs: WoDef[] = [
    // ปิดงาน + อนุมัติแล้ว (กระจายหลายเดือน ให้รายงานค่าใช้จ่ายมีข้อมูล)
    {
      v: "v2",
      type: "PREVENTIVE",
      status: "COMPLETED",
      title: "เปลี่ยนน้ำมันเครื่อง + ไส้กรอง",
      plan: "v2:OIL_CHANGE",
      provider: "internal",
      created: 150,
      completedAfter: 1,
      approval: "APPROVED",
      approvedAfter: 1,
      lines: [
        {
          itemType: "PART",
          part: "oilDiesel",
          quantity: 8,
          service: "OIL_CHANGE",
        },
        {
          itemType: "PART",
          part: "oilFilter",
          quantity: 1,
          service: "OIL_FILTER",
        },
        { itemType: "LABOR", description: "ค่าแรงเปลี่ยนถ่าย", unitCost: 300 },
      ],
    },
    {
      v: "v4",
      type: "CORRECTIVE",
      status: "COMPLETED",
      priority: "HIGH",
      title: "ซ่อมระบบเบรก",
      mode: "EXTERNAL",
      provider: "garage",
      created: 110,
      completedAfter: 3,
      approval: "APPROVED",
      approvedAfter: 2,
      invoice: true,
      lines: [
        {
          itemType: "PART",
          description: "ชุดซ่อมแม่ปั๊มเบรก",
          unitCost: 4_500,
        },
        { itemType: "LABOR", description: "ค่าแรงซ่อมเบรก", unitCost: 2_500 },
      ],
    },
    {
      v: "v1",
      type: "PREVENTIVE",
      status: "COMPLETED",
      title: "เช็กระยะ 50,000 กม.",
      mode: "EXTERNAL",
      provider: "dealer",
      created: 75,
      completedAfter: 0,
      approval: "APPROVED",
      approvedAfter: 3,
      invoice: true,
      lines: [
        {
          itemType: "LABOR",
          description: "ค่าบริการเช็กระยะ",
          unitCost: 1_800,
          service: "GENERAL_CHECK",
        },
        {
          itemType: "PART",
          description: "น้ำมันเครื่องสังเคราะห์",
          quantity: 7,
          unitCost: 290,
          service: "OIL_CHANGE",
        },
        { itemType: "OTHER", description: "ค่าน้ำยาล้างหัวฉีด", unitCost: 450 },
      ],
    },
    {
      v: "v5",
      type: "PREVENTIVE",
      status: "COMPLETED",
      title: "สลับยาง + ตั้งศูนย์",
      mode: "EXTERNAL",
      provider: "tire",
      created: 45,
      completedAfter: 0,
      approval: "APPROVED",
      approvedAfter: 1,
      invoice: true,
      lines: [
        {
          itemType: "LABOR",
          description: "สลับยาง",
          unitCost: 400,
          service: "TIRE_ROTATION",
        },
        { itemType: "LABOR", description: "ตั้งศูนย์ถ่วงล้อ", unitCost: 800 },
      ],
    },
    {
      v: "v3",
      type: "PREVENTIVE",
      status: "COMPLETED",
      title: "เปลี่ยนน้ำมันเครื่อง",
      plan: "v3:OIL_CHANGE",
      provider: "internal",
      created: 20,
      completedAfter: 0,
      approval: "APPROVED",
      approvedAfter: 1,
      lines: [
        { itemType: "PART", part: "oil", quantity: 4, service: "OIL_CHANGE" },
        {
          itemType: "PART",
          part: "oilFilter",
          quantity: 1,
          service: "OIL_FILTER",
        },
        { itemType: "LABOR", description: "ค่าแรง", unitCost: 200 },
      ],
    },
    {
      v: "v2",
      type: "CORRECTIVE",
      status: "COMPLETED",
      title: "เปลี่ยนผ้าเบรกหน้า",
      provider: "internal",
      created: 6,
      completedAfter: 1,
      approval: "APPROVED",
      approvedAfter: 0,
      lines: [
        {
          itemType: "PART",
          part: "brakePad",
          quantity: 1,
          service: "BRAKE_PADS",
        },
        {
          itemType: "LABOR",
          description: "ค่าแรงเปลี่ยนผ้าเบรก",
          unitCost: 500,
        },
      ],
    },
    {
      v: "v6",
      type: "ACCIDENT",
      status: "COMPLETED",
      priority: "HIGH",
      title: "ซ่อมกันชนหลังจากอุบัติเหตุ",
      mode: "EXTERNAL",
      provider: "garage",
      created: 4,
      completedAfter: 2,
      approval: "APPROVED",
      approvedAfter: 0,
      invoice: true,
      lines: [
        { itemType: "PART", description: "กันชนหลัง", unitCost: 6_800 },
        { itemType: "LABOR", description: "ค่าแรงพ่นสี", unitCost: 3_500 },
      ],
    },
    // ปิดงาน รออนุมัติ / ไม่อนุมัติ
    {
      v: "v1",
      type: "CORRECTIVE",
      status: "COMPLETED",
      title: "เปลี่ยนหลอดไฟหน้า",
      provider: "internal",
      created: 3,
      completedAfter: 0,
      approval: "PENDING",
      lines: [
        { itemType: "PART", part: "bulb", quantity: 2 },
        { itemType: "LABOR", description: "ค่าแรง", unitCost: 100 },
      ],
    },
    {
      v: "v5",
      type: "CORRECTIVE",
      status: "COMPLETED",
      title: "เปลี่ยนแบตเตอรี่",
      mode: "EXTERNAL",
      provider: "dealer",
      created: 2,
      completedAfter: 0,
      approval: "PENDING",
      invoice: true,
      lines: [
        {
          itemType: "PART",
          description: "แบตเตอรี่ 80Ah",
          unitCost: 4_200,
          service: "BATTERY",
        },
      ],
    },
    {
      v: "v3",
      type: "CORRECTIVE",
      status: "COMPLETED",
      title: "ล้างแอร์",
      mode: "EXTERNAL",
      provider: "garage",
      created: 12,
      completedAfter: 1,
      approval: "REJECTED",
      approvedAfter: 1,
      invoice: true,
      lines: [
        { itemType: "LABOR", description: "ล้างแอร์ใหญ่", unitCost: 3_000 },
      ],
    },
    // งานที่ยังไม่ปิด
    {
      v: "v4",
      type: "CORRECTIVE",
      status: "IN_PROGRESS",
      priority: "CRITICAL",
      title: "เครื่องยนต์ร้อนจัด",
      description: "เข็มความร้อนขึ้นสูงขณะวิ่งทางไกล",
      provider: "internal",
      created: 2,
      lines: [
        { itemType: "PART", part: "coolant", quantity: 4, service: "COOLANT" },
        { itemType: "LABOR", description: "ตรวจหารอยรั่ว", unitCost: 600 },
      ],
    },
    {
      v: "v2",
      type: "CORRECTIVE",
      status: "ON_HOLD",
      priority: "HIGH",
      title: "เกียร์เข้ายาก",
      description: "รออะไหล่ชุดคลัตช์",
      mode: "EXTERNAL",
      provider: "dealer",
      created: 5,
      lines: [],
    },
    {
      v: "v1",
      type: "PREVENTIVE",
      status: "SCHEDULED",
      title: "เปลี่ยนน้ำมันเครื่องตามระยะ",
      plan: "v1:OIL_CHANGE",
      provider: "internal",
      created: 1,
      lines: [],
    },
    {
      v: "v6",
      type: "INSPECTION",
      status: "SCHEDULED",
      priority: "LOW",
      title: "ตรวจสภาพก่อนต่อประกัน",
      mode: "EXTERNAL",
      provider: "dealer",
      created: 1,
      lines: [],
    },
    {
      v: "v5",
      type: "CORRECTIVE",
      status: "DRAFT",
      title: "มีเสียงดังช่วงล่าง",
      description: "แจ้งโดยคนขับ ดังตอนผ่านลูกระนาด",
      created: 0,
      lines: [],
    },
    {
      v: "v3",
      type: "CORRECTIVE",
      status: "DRAFT",
      priority: "LOW",
      title: "ใบปัดน้ำฝนกวาดไม่สะอาด",
      created: 0,
      lines: [],
    },
    {
      v: "v1",
      type: "CORRECTIVE",
      status: "CANCELLED",
      title: "ไฟเตือนเครื่องยนต์ (ตรวจแล้วไม่พบปัญหา)",
      provider: "internal",
      created: 30,
      lines: [],
    },
  ];

  const year = now.getFullYear();
  let approvalSeq = 0;
  for (const [i, w] of woDefs.entries()) {
    const createdAt = daysAgo(w.created, 8);
    const mode = w.mode ?? "IN_HOUSE";
    const isClosed = w.status === "COMPLETED";
    const startedAt = ["IN_PROGRESS", "ON_HOLD", "COMPLETED"].includes(w.status)
      ? daysAgo(w.created, 10)
      : null;
    const completedAt = isClosed
      ? daysAgo(w.created - (w.completedAfter ?? 0), 16)
      : null;
    const approvedAt =
      w.approval && w.approval !== "PENDING" && completedAt
        ? new Date(
            completedAt.getTime() + (w.approvedAfter ?? 0) * DAY + 2 * 3600_000,
          )
        : null;
    const scheduledAt =
      w.status === "SCHEDULED"
        ? daysFromNow(3 + (i % 5))
        : w.status !== "DRAFT"
          ? createdAt
          : null;

    const items = w.lines.map((l) => {
      const part = l.part ? parts[l.part] : null;
      const quantity = l.quantity ?? 1;
      const unitCost = part ? part.unitCost : (l.unitCost ?? 0);
      return {
        itemType: l.itemType,
        description: l.description ?? part!.name,
        quantity,
        unitCost,
        totalCost: quantity * unitCost,
        serviceTypeId: l.service ? st[l.service].id : null,
        partId: part ? parts[l.part!].id : null,
        partKey: l.part,
      };
    });
    const sum = (t: Line["itemType"]) =>
      items
        .filter((x) => x.itemType === t)
        .reduce((a, x) => a + x.totalCost, 0);
    const laborCost = sum("LABOR");
    const partsCost = sum("PART");
    const otherCost = sum("OTHER");

    const vehicle = vehicles[w.v];
    const wo = await prisma.workOrder.create({
      data: {
        code: `${WO_PREFIX}${year}-${String(i + 1).padStart(4, "0")}`,
        vehicleId: vehicle.id,
        type: w.type,
        status: w.status,
        priority: w.priority ?? "MEDIUM",
        title: w.title,
        description: w.description,
        odometerKm: vehicle.km - w.created * 60,
        scheduledAt,
        startedAt,
        completedAt,
        laborCost,
        partsCost,
        otherCost,
        totalCost: laborCost + partsCost + otherCost,
        repairMode: mode,
        invoiceNumber: w.invoice
          ? `INV-TEST-${String(i + 1).padStart(4, "0")}`
          : null,
        invoiceDate: w.invoice && completedAt ? completedAt : null,
        maintenancePlanId: w.plan ? plans[w.plan] : null,
        providerId: w.provider ? providers[w.provider] : null,
        reportedById: users[["driver1", "driver2", "driver3"][i % 3]],
        assignedToId:
          mode === "IN_HOUSE" && w.status !== "DRAFT"
            ? users[i % 2 ? "tech1" : "tech2"]
            : null,
        approvalStatus: isClosed ? (w.approval ?? "PENDING") : null,
        approvalNumber:
          approvedAt && w.approval === "APPROVED"
            ? `${WO_PREFIX}AP-${year}-${String(++approvalSeq).padStart(4, "0")}`
            : null,
        approvedAt,
        approvedById: approvedAt ? users.manager : null,
        approvalNote:
          w.approval === "REJECTED"
            ? "ไม่อยู่ในงบประมาณ / ไม่ได้ขออนุมัติก่อนซ่อม"
            : null,
        expenseAccount: w.approval === "APPROVED" ? "5301-01" : null,
        notes: "ข้อมูลทดสอบ",
        createdAt,
        items: {
          create: items.map(({ partKey: _, ...x }) => ({ ...x, createdAt })),
        },
      },
    });

    // อะไหล่จากสต็อกที่ใช้ในใบสั่งงาน → OUT; งานยกเลิกไม่มีรายการ จึงไม่มี RETURN ตรงนี้
    for (const it of items) {
      if (!it.partKey) continue;
      move(it.partKey, "OUT", -it.quantity, startedAt ?? createdAt, {
        workOrderId: wo.id,
        note: `เบิกใช้: ใบสั่งงาน ${wo.code}`,
        createdById: wo.assignedToId,
      });
    }
  }

  // ตัวอย่าง RETURN: เบิกเกินแล้วคืน
  move("oil", "OUT", -2, daysAgo(10), {
    note: "เบิกสำรอง",
    createdById: users.tech2,
  });
  move("oil", "RETURN", 2, daysAgo(9), {
    note: "คืนของที่เบิกสำรอง",
    createdById: users.tech2,
  });

  movements.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  for (const m of movements) {
    balance[m.key] = (balance[m.key] ?? 0) + Number(m.quantity);
    if (balance[m.key] < 0) throw new Error(`สต็อกทดสอบ ${m.key} ติดลบ`);
    m.balanceAfter = balance[m.key];
  }
  await prisma.stockMovement.createMany({
    data: movements.map(({ key: _, ...m }) => m),
  });
  for (const [key, qty] of Object.entries(balance)) {
    await prisma.part.update({
      where: { id: parts[key].id },
      data: { stockQuantity: qty },
    });
  }

  console.log("สร้างข้อมูลทดสอบแล้ว:", {
    users: userData.length,
    providers: providerData.length,
    vehicles: vehicleData.length,
    documents: docs.length,
    maintenancePlans: planDefs.length,
    parts: partDefs.length,
    stockMovements: movements.length,
    workOrders: woDefs.length,
  });
}

// ───────────────────────────── main ─────────────────────────────

async function main() {
  const [cmd] = process.argv.slice(2);
  const force = process.argv.includes("--force");
  if (cmd !== "seed" && cmd !== "clean") {
    console.error("ใช้: tsx prisma/test-data.ts <seed|clean> [--force]");
    process.exit(1);
  }
  if (process.env.NODE_ENV === "production" && !force) {
    console.error("NODE_ENV=production: ไม่รัน (ใส่ --force ถ้าตั้งใจ)");
    process.exit(1);
  }
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("ไม่พบ DATABASE_URL_UNPOOLED / DATABASE_URL");
  const u = new URL(url);
  console.log(`ฐานข้อมูล: ${u.host}${u.pathname}`);

  await clean();
  if (cmd === "seed") await seed();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
