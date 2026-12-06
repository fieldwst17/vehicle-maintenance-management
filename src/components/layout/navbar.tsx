"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { navGroups, type NavItem } from "./nav-items";
import { NavBadge, useNavBadges } from "./nav-badge";

function Brand() {
  return (
    <Link href="/" className="group flex shrink-0 items-center gap-3">
      <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-primary to-primary-2 text-white shadow-glow transition-transform duration-500 group-hover:rotate-[20deg]">
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      </span>
      <div className="leading-tight">
        <p className="font-semibold">FleetCare</p>
        {/* Subtitle only where there is room for it next to the menu */}
        <p className="text-xs text-muted lg:hidden 2xl:block">ระบบซ่อมบำรุงยานพาหนะ</p>
      </div>
    </Link>
  );
}

function useIsActive() {
  const pathname = usePathname();
  return (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
}

/**
 * Small popover anchored to its button: closes on outside click, Esc (focus returns to the button)
 * or a click on a link inside it (so it is closed after navigating).
 */
export function Dropdown({
  trigger,
  label,
  align = "left",
  className,
  panelClassName,
  children,
}: {
  trigger: ReactNode;
  label: string;
  align?: "left" | "right";
  className?: string;
  panelClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={panelId}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) setOpen(false);
          }}
          className={cn(
            "absolute top-full z-40 mt-2 rounded-2xl border border-border bg-surface p-2 shadow-lift animate-[select-in_160ms_cubic-bezier(0.22,1,0.36,1)]",
            align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left",
            panelClassName,
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

const linkBase = "flex items-center gap-2 rounded-xl px-3 py-2 text-sm whitespace-nowrap transition-colors duration-200";
const linkTone = (active: boolean) => (active ? "bg-primary-soft font-medium text-primary" : "text-muted hover:bg-surface-2 hover:text-fg");

/** Horizontal menu for desktop: inline groups as links, collapsed groups (master data) as a dropdown */
function DesktopNav({ hiddenHrefs }: { hiddenHrefs: string[] }) {
  const isActive = useIsActive();
  const { data: badges } = useNavBadges();
  const visible = (items: NavItem[]) => items.filter((i) => !hiddenHrefs.includes(i.href));

  return (
    <nav aria-label="เมนูหลัก" className="hidden min-w-0 items-center gap-1 lg:flex">
      {navGroups.map((group) => {
        const items = visible(group.items);
        if (items.length === 0) return null;

        if (!group.collapsed) {
          return items.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(linkBase, linkTone(active))}>
                <Icon className="hidden size-4 xl:block" />
                {label}
                <NavBadge href={href} />
              </Link>
            );
          });
        }

        const groupActive = items.some((i) => isActive(i.href));
        const groupHasBadge = items.some((i) => badges?.[i.href]);
        return (
          <Dropdown
            key={group.label}
            label={group.label}
            className={cn(linkBase, linkTone(groupActive))}
            panelClassName="w-60"
            trigger={
              <>
                {group.label}
                {groupHasBadge ? <span className="size-2 rounded-full bg-danger" aria-hidden /> : null}
                <ChevronDown className="size-4" />
              </>
            }
          >
            <ul className="flex flex-col gap-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link href={href} aria-current={active ? "page" : undefined} className={cn(linkBase, "py-2.5", linkTone(active))}>
                      <Icon className="size-4" />
                      <span className="flex-1">{label}</span>
                      <NavBadge href={href} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Dropdown>
        );
      })}
    </nav>
  );
}

/** Vertical menu inside the mobile drawer, grouped with headings */
function DrawerNav({ hiddenHrefs, onNavigate }: { hiddenHrefs: string[]; onNavigate: () => void }) {
  const isActive = useIsActive();
  return (
    <nav aria-label="เมนูหลัก" className="flex flex-col gap-6">
      {navGroups.map((group) => {
        const items = group.items.filter((i) => !hiddenHrefs.includes(i.href));
        if (items.length === 0) return null;
        return (
          <div key={group.label}>
            <p className="mb-2 px-3 text-[11px] font-medium uppercase tracking-wider text-muted/80">{group.label}</p>
            <ul className="flex flex-col gap-1">
              {items.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={cn(linkBase, "gap-3 py-2.5", linkTone(active))}>
                      <Icon className="size-[18px]" />
                      <span className="flex-1">{label}</span>
                      <NavBadge href={href} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

/** Sticky top bar: menu inline on desktop, drawer behind the ☰ button below lg; user menu on the right at every size */
export function Navbar({ hiddenHrefs = [], userMenu }: { hiddenHrefs?: string[]; userMenu?: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-surface/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-4 sm:px-6 lg:gap-6 lg:px-10">
          <button
            onClick={() => setOpen(true)}
            aria-label="เปิดเมนู"
            aria-expanded={open}
            className="-ml-2 rounded-xl p-2 text-muted transition hover:bg-surface-2 hover:text-fg active:scale-95 lg:hidden"
          >
            <Menu className="size-5" />
          </button>
          <Brand />
          <DesktopNav hiddenHrefs={hiddenHrefs} />
          <div className="ml-auto flex shrink-0 items-center">{userMenu}</div>
        </div>
      </header>

      {/* Mobile drawer (opens from the left, the same side as the menu button) */}
      <div className={cn("fixed inset-0 z-40 lg:hidden", open ? "pointer-events-auto" : "pointer-events-none")} inert={!open}>
        <div onClick={() => setOpen(false)} className={cn("absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity duration-300", open ? "opacity-100" : "opacity-0")} />
        <aside
          className={cn(
            "absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-8 overflow-y-auto border-r border-border bg-surface px-4 py-5 shadow-lift transition-transform duration-300 ease-out",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="flex items-center justify-between">
            <Brand />
            <button onClick={() => setOpen(false)} aria-label="ปิดเมนู" className="rounded-xl p-2 text-muted transition hover:rotate-90 hover:bg-surface-2">
              <X className="size-5" />
            </button>
          </div>
          <DrawerNav hiddenHrefs={hiddenHrefs} onNavigate={() => setOpen(false)} />
        </aside>
      </div>
    </>
  );
}
