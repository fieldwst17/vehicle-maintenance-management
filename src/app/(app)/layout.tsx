import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { Eye, LogIn, LogOut } from "lucide-react";
import { exitGuestAction, signOutAction } from "@/app/actions/auth";
import { ReadOnlyProvider } from "@/components/auth/read-only";
import { Dropdown, Navbar } from "@/components/layout/navbar";
import { QueryProvider } from "@/components/providers/query-provider";
import { Skeleton } from "@/components/ui/data";
import { SubmitButton } from "@/components/ui/submit-button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { deniedRedirectPath, getViewer, type Viewer } from "@/lib/auth/viewer";
import { initials } from "@/lib/format";
import { userRole } from "@/lib/labels";
import { getAppSettings } from "@/lib/settings";

/** Layout for every page after sign-in / guest mode: top navbar + access check */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <Suspense fallback={<NavbarSkeleton />}>
        <AppNavbar />
      </Suspense>
      <main>
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          <Suspense fallback={<Skeleton className="h-16 w-80" />}>
            <AccessGate>{children}</AccessGate>
          </Suspense>
        </div>
      </main>
    </QueryProvider>
  );
}


/**
 * Checks access on the server: users must be on the users page and active; guests get read-only access.
 * Someone with a session who isn't on the allowlist is signed out.
 */
async function AccessGate({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect(await deniedRedirectPath());

  if (viewer.kind === "guest") {
    return (
      <ReadOnlyProvider readOnly>
        <GuestBanner />
        {children}
      </ReadOnlyProvider>
    );
  }
  return <ReadOnlyProvider readOnly={false}>{children}</ReadOnlyProvider>;
}

function GuestBanner() {
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-info/25 bg-info-soft px-4 py-3 animate-fade-up sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3 text-sm">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-info/15 text-info"><Eye className="size-[18px]" /></span>
        <div>
          <p className="font-medium text-fg">คุณกำลังดูในโหมดผู้เยี่ยมชม</p>
          <p className="text-muted">ดูข้อมูลได้อย่างเดียว เข้าสู่ระบบเพื่อเพิ่มหรือแก้ไขข้อมูล</p>
        </div>
      </div>
      <form action={exitGuestAction}>
        <SubmitButton size="sm" variant="primary"><LogIn />เข้าสู่ระบบ</SubmitButton>
      </form>
    </div>
  );
}

/** Static navbar placeholder while the user loads (no hooks like usePathname, which aren't allowed in a Suspense fallback) */
function NavbarSkeleton() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-10">
        <Skeleton className="h-9 w-36" />
        <div className="hidden gap-2 lg:flex">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-24" />
          ))}
        </div>
        <Skeleton className="ml-auto size-9 rounded-full" />
      </div>
    </header>
  );
}


async function AppNavbar() {
  const [viewer, settings] = await Promise.all([getViewer(), getAppSettings()]);
  const hidden = [
    ...(viewer?.kind === "user" ? [] : ["/users", "/settings"]),
    ...(settings.inventoryEnabled ? [] : ["/parts"]), // no stock kept → no stock menu
  ];
  return <Navbar hiddenHrefs={hidden} userMenu={<UserMenu viewer={viewer} />} />;
}

/** Avatar button at the right of the navbar; opens the theme toggle and the account card (with sign out) */
function UserMenu({ viewer }: { viewer: Viewer }) {
  if (!viewer) return null;
  return (
    <Dropdown
      label="บัญชีผู้ใช้"
      align="right"
      className="rounded-full transition hover:ring-4 hover:ring-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      panelClassName="w-72 space-y-2"
      trigger={<ViewerAvatar viewer={viewer} />}
    >
      <ViewerCard viewer={viewer} />
      <ThemeToggle />
    </Dropdown>
  );
}

function ViewerAvatar({ viewer }: { viewer: NonNullable<Viewer> }) {
  const guest = viewer.kind === "guest";
  return (
    <span
      className={
        guest
          ? "grid size-10 shrink-0 place-items-center rounded-full bg-info-soft text-info"
          : "grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-primary-2 text-sm font-semibold text-white shadow-glow"
      }
    >
      {guest ? <Eye className="size-[18px]" /> : initials(viewer.user.name)}
    </span>
  );
}

function ViewerCard({ viewer }: { viewer: Viewer }) {
  if (!viewer) return null;
  const guest = viewer.kind === "guest";
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2/60 p-3">
      <ViewerAvatar viewer={viewer} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{guest ? "ผู้เยี่ยมชม" : viewer.user.name}</p>
        <p className="truncate text-xs text-muted">{guest ? "ดูได้อย่างเดียว" : userRole[viewer.user.role].label}</p>
      </div>
      <form action={guest ? exitGuestAction : signOutAction}>
        <SubmitButton
          variant="ghost"
          size="icon"
          aria-label={guest ? "เข้าสู่ระบบ" : "ออกจากระบบ"}
          title={guest ? "เข้าสู่ระบบ" : "ออกจากระบบ"}
          className={guest ? "hover:bg-primary-soft hover:text-primary" : "hover:bg-danger-soft hover:text-danger"}
        >
          {guest ? <LogIn /> : <LogOut />}
        </SubmitButton>
      </form>
    </div>
  );
}
