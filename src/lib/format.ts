// Display helpers: Thai-locale date, currency, number formatting

type DecimalLike = { toString(): string } | number | string | null | undefined;

export function toNumber(value: DecimalLike): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : Number(value.toString());
}

const thb = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("th-TH");
const dateFmt = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
const dateTimeFmt = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

export const formatMoney = (v: DecimalLike) => thb.format(toNumber(v));
export const formatNumber = (v: DecimalLike) => num.format(toNumber(v));
export const formatKm = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${num.format(v)} กม.`);
export const formatDate = (d: Date | null | undefined) => (d ? dateFmt.format(d) : "—");
export const formatDateTime = (d: Date | null | undefined) => (d ? dateTimeFmt.format(d) : "—");

/** Date `days` days from now */
export function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

/** Days from today to `d` (negative = already past) */
export function daysUntil(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** yyyy-mm-dd for <input type="date">, as the calendar date in Bangkok (toISOString would give the UTC date: yesterday before 07:00) */
export function toDateInput(d: Date | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}

/**
 * Up to two initials for an avatar. Thai words can start with a leading vowel (เ แ โ ใ ไ) that is written
 * before the consonant it belongs to: skip it, so "เกียรติ" gives "ก", not "เ".
 */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/^[เแโใไ]/, "")[0] ?? word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
