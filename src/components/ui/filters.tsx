"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterX, Search, X } from "lucide-react";
import { SEARCH_PARAM } from "@/lib/search";
import { cn } from "@/lib/cn";
import { Select } from "./select";
import { Spinner } from "./spinner";

/**
 * Search box for list pages: writes ?q= to the URL (300ms after typing stops), keeping the other params.
 * The page reads it with getSearchQuery() from @/lib/search. Esc or the × button clears it.
 */
export function SearchInput({ placeholder = "ค้นหา…", className }: { placeholder?: string; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlValue = params.get(SEARCH_PARAM) ?? "";
  const [value, setValue] = useState(urlValue);
  const [pending, startTransition] = useTransition();
  // The last ?q= this box wrote (or read). A different ?q= means the URL changed elsewhere
  // (Back/Forward, a nav link, "ล้างตัวกรอง"): show that instead of writing the old text back over it.
  const syncedRef = useRef(urlValue);

  useEffect(() => {
    if (urlValue === syncedRef.current) return;
    syncedRef.current = urlValue;
    setValue(urlValue); // following a URL change made outside this box
  }, [urlValue]);

  useEffect(() => {
    const next = value.trim();
    if (next === urlValue) return;
    const t = setTimeout(() => {
      syncedRef.current = next;
      const nextParams = new URLSearchParams(params);
      if (next) nextParams.set(SEARCH_PARAM, next);
      else nextParams.delete(SEARCH_PARAM);
      startTransition(() => router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false }));
    }, 300);
    return () => clearTimeout(t);
  }, [value, urlValue, params, pathname, router]);

  return (
    <div role="search" className={cn("group relative w-full sm:w-72", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted transition-colors group-focus-within:text-primary" />
      <input
        type="search"
        enterKeyHint="search"
        aria-label={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            setValue("");
          }
        }}
        placeholder={placeholder}
        className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-9 text-sm shadow-soft transition-all hover:border-primary/40 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15 [&::-webkit-search-cancel-button]:appearance-none"
      />
      <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
        {pending ? (
          <Spinner className="mr-1 text-primary" />
        ) : value ? (
          <button
            type="button"
            onClick={() => setValue("")}
            aria-label="ล้างคำค้นหา"
            title="ล้างคำค้นหา"
            className="rounded-lg p-1 text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </span>
    </div>
  );
}

/** Date range filter (?from=&to=) with current-month / last-month / this-year shortcuts */
export function DateRangeFilter({ from, to }: { from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  // While a year is being typed the date input reports 0002, 0020, 0202…: only navigate on a plausible full date
  const complete = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 2000;
  const apply = (f: string, t: string) => {
    if (!complete(f) || !complete(t)) return;
    const next = new URLSearchParams(params);
    next.set("from", f);
    next.set("to", t);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // "Today" in Bangkok on both server and client, so the highlighted preset matches after hydration
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  const presets = [
    { label: "เดือนนี้", f: new Date(now.getFullYear(), now.getMonth(), 1), t: new Date(now.getFullYear(), now.getMonth() + 1, 0) },
    { label: "เดือนที่แล้ว", f: new Date(now.getFullYear(), now.getMonth() - 1, 1), t: new Date(now.getFullYear(), now.getMonth(), 0) },
    { label: "ปีนี้", f: new Date(now.getFullYear(), 0, 1), t: new Date(now.getFullYear(), 11, 31) },
  ];
  const dateInput =
    "h-10 rounded-xl border border-border bg-surface px-3 text-sm shadow-soft transition hover:border-primary/40 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Uncontrolled (typing a year mid-way must not snap back); key re-mounts them when the URL range changes */}
      <input key={`f-${from}`} type="date" aria-label="ตั้งแต่วันที่" defaultValue={from} max={to} onChange={(e) => apply(e.target.value, to)} className={dateInput} />
      <span className="text-sm text-muted">ถึง</span>
      <input key={`t-${to}`} type="date" aria-label="ถึงวันที่" defaultValue={to} min={from} onChange={(e) => apply(from, e.target.value)} className={dateInput} />
      <div className="flex gap-1 rounded-xl border border-border bg-surface p-1 shadow-soft">
        {presets.map((p) => {
          const active = ymd(p.f) === from && ymd(p.t) === to;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => apply(ymd(p.f), ymd(p.t))}
              className={cn(
                "rounded-lg px-2.5 py-1 text-sm transition-all active:scale-95",
                active ? "bg-gradient-to-br from-primary to-primary-2 text-white shadow-glow" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      {pending ? <Spinner className="text-primary" /> : null}
    </div>
  );
}

/**
 * Dropdown filter that sets ?{param}=value in the URL (other params kept), with its name shown above it.
 * "allLabel" is the first choice and clears it. Highlighted while a value is chosen, so active filters stand out.
 */
export function FilterSelect({
  param,
  label,
  allLabel = "ทั้งหมด",
  options,
}: {
  param: string;
  /** Shown above the dropdown and used as its accessible name, e.g. "สถานะ" */
  label: string;
  /** First choice that removes the filter (default "ทั้งหมด"; pass e.g. "ทั้งหมด (18)" to show a count) */
  allLabel?: string;
  options: { value: string; label: string; count?: number }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const value = params.get(param) ?? "";

  function change(next: string) {
    const nextParams = new URLSearchParams(params);
    if (next) nextParams.set(param, next);
    else nextParams.delete(param);
    startTransition(() => router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false }));
  }

  return (
    <div className="w-full sm:w-44">
      <p aria-hidden className="mb-1.5 px-1 text-xs font-medium text-muted">
        {label}
      </p>
      <Select
        key={value} // re-mount when the URL changes elsewhere (clear button, back/forward) so the shown value follows it
        name={param}
        ariaLabel={label}
        placeholder={allLabel}
        value={value}
        onValueChange={change}
        options={options.map((o) => ({ value: o.value, label: o.count === undefined ? o.label : `${o.label} (${o.count})` }))}
        className={cn("h-10 shadow-soft", value && "border-primary/50 bg-primary-soft/40 font-medium text-primary")}
      />
    </div>
  );
}

/** "Clear filters" link, shown only while one of the given params is set; keeps the search text and other params */
export function ClearFilters({ params: keys }: { params: string[] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  if (!keys.some((k) => params.has(k))) return null;
  const next = new URLSearchParams(params);
  keys.forEach((k) => next.delete(k));
  return (
    <Link
      href={`${pathname}?${next.toString()}`}
      replace
      scroll={false}
      className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm text-muted transition hover:bg-surface-2 hover:text-fg"
    >
      <FilterX className="size-4" />
      ล้างตัวกรอง
    </Link>
  );
}
