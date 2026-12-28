"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/providers";
import { MiniPlayer } from "@/components/player/MiniPlayer";
import { FullPlayer } from "@/components/player/FullPlayer";
import {
  IconHome,
  IconSearch,
  IconLibrary,
  IconDisc,
  IconHeart,
  IconSpark,
  IconUsers,
  IconWave,
  IconBell,
  IconChart,
  IconSettings,
  IconShield,
  IconCollapse,
  IconExpand,
  IconChevronLeft,
  IconChevronRight,
  IconMenu,
  IconPlus,
  IconDownload,
  IconLink,
} from "@/components/ui/icons";
import { RoleBadge } from "@/components/ui/primitives";

const NAV = [
  { href: "/", label: "Home", icon: IconHome },
  { href: "/search", label: "Search", icon: IconSearch },
  { href: "/library", label: "Your Library", icon: IconLibrary },
  { href: "/eras", label: "Eras", icon: IconDisc },
  { href: "/playlists", label: "Playlists", icon: IconPlus },
  { href: "/liked", label: "Liked Songs", icon: IconHeart },
  { href: "/dj", label: "AI DJ", icon: IconSpark },
  { href: "/jam", label: "Jam", icon: IconUsers },
  { href: "https://cartivault.vercel.app", label: "CartiVault", icon: IconLink, external: true },
  { href: "/studio", label: "Mix Studio", icon: IconWave },
  { href: "/announcements", label: "Announcements", icon: IconBell },
  { href: "/download", label: "Download", icon: IconDownload },
  { href: "/stats", label: "Statistics", icon: IconChart },
  { href: "/settings", label: "Settings", icon: IconSettings },
];

const MOBILE_NAV = [
  { href: "/", label: "Home", icon: IconHome },
  { href: "/search", label: "Search", icon: IconSearch },
  { href: "/eras", label: "Eras", icon: IconDisc },
  { href: "/library", label: "Library", icon: IconLibrary },
  { href: "/dj", label: "DJ", icon: IconSpark },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem("cv:sidebar") === "collapsed");
    // The desktop app hides the OS title bar and uses this header as the drag area.
    if (/Electron/i.test(navigator.userAgent)) document.documentElement.dataset.electron = "1";
  }, []);

  useEffect(() => {
    setMobileMenu(false);
  }, [pathname]);

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      localStorage.setItem("cv:sidebar", prev ? "expanded" : "collapsed");
      return !prev;
    });
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="min-h-dvh bg-ink">
      {/* desktop sidebar */}
      <aside
        className="fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-white/8 bg-coal/80 backdrop-blur-xl transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex"
        style={{ width: collapsed ? "var(--sidebar-collapsed)" : "var(--sidebar)" }}
      >
        <div className="flex h-[68px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <BrandMark />
            {!collapsed ? (
              <span className="flex flex-col leading-none">
                <span className="text-[13px] font-semibold tracking-[0.02em]">CARTIFM</span>
                <span className="mt-1 text-[8.5px] uppercase tracking-[0.24em] text-muted">Archive player</span>
              </span>
            ) : null}
          </Link>
        </div>

        <nav className="mt-1 flex-1 space-y-0.5 overflow-y-auto px-2 pb-4 hide-scrollbar">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = !item.external && isActive(item.href);
            const className = `nav-item group relative flex h-9 items-center gap-3 rounded-[6px] px-2.5 text-[12.5px] transition-all duration-200 ${
              active
                ? "bg-white/[0.07] font-medium text-bone"
                : "text-muted hover:translate-x-0.5 hover:bg-white/[0.04] hover:text-bone"
            }`;
            const inner = (
              <>
                {active ? <span className="nav-indicator absolute inset-y-2 left-0 w-[2px] rounded-full bg-accent" /> : null}
                <Icon size={16} className={active ? "text-accent" : "transition-transform duration-200 group-hover:scale-110"} />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
                {!collapsed && item.external ? <span className="ml-auto text-[10px] text-faint">↗</span> : null}
              </>
            );
            return item.external ? (
              <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer" className={className} title={`${item.label} (opens in a new tab)`}>
                {inner}
              </a>
            ) : (
              <Link key={item.href} href={item.href} className={className} title={item.label} aria-current={active ? "page" : undefined}>
                {inner}
              </Link>
            );
          })}
          {hasAdmin(me?.role) ? (
            <Link
              href="/admin"
              className={`group mt-2 flex h-9 items-center gap-3 rounded-[4px] px-2.5 text-[12.5px] transition-colors ${
                isActive("/admin") ? "bg-white/[0.07] text-bone" : "text-muted hover:bg-white/[0.04] hover:text-bone"
              }`}
            >
              <IconShield size={16} />
              {!collapsed ? <span>Admin</span> : null}
            </Link>
          ) : null}
        </nav>

        <div className="border-t border-white/8 p-2">
          <button
            onClick={toggleSidebar}
            aria-expanded={!collapsed}
            className="flex h-8 w-full items-center gap-3 rounded-[4px] px-2.5 text-[11px] uppercase tracking-[0.14em] text-faint transition-colors hover:bg-white/[0.04] hover:text-bone"
          >
            {collapsed ? <IconExpand size={14} /> : <IconCollapse size={14} />}
            {!collapsed ? <span>Collapse</span> : null}
          </button>
        </div>
      </aside>

      {/* mobile drawer */}
      {mobileMenu ? (
        <div className="fixed inset-0 z-[70] md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileMenu(false)} />
          <div className="drawer-in absolute inset-y-0 right-0 w-[280px] border-l border-white/10 bg-coal p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="eyebrow">Menu</span>
              <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setMobileMenu(false)} aria-label="Close menu">
                <IconMenu size={16} />
              </button>
            </div>
            <div className="space-y-0.5">
              {[...NAV.slice(4), ...(hasAdmin(me?.role) ? [{ href: "/admin", label: "Admin", icon: IconShield }] : [])].map((item) => {
                const Icon = item.icon;
                return (
                  item.external ? (
                    <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center gap-3 rounded px-2 text-[13px] text-muted hover:bg-white/5 hover:text-bone">
                      <Icon size={16} />
                      {item.label} <span className="text-[10px] text-faint">↗</span>
                    </a>
                  ) : (
                    <Link key={item.href} href={item.href} className="flex h-10 items-center gap-3 rounded px-2 text-[13px] text-muted hover:bg-white/5 hover:text-bone">
                      <Icon size={16} />
                      {item.label}
                    </Link>
                  )
                );
              })}
            </div>
            <div className="mt-6 border-t border-white/8 pt-4">
              <AccountChip compact />
            </div>
          </div>
        </div>
      ) : null}

      {/* main column */}
      <div className="transition-[padding] duration-200" style={{ paddingLeft: collapsed ? undefined : undefined }}>
        <div className="md:pl-[var(--sidebar)]" data-collapsed={collapsed}>
          <header className="app-header sticky top-0 z-30 flex h-[54px] items-center gap-2 border-b border-white/8 bg-ink/85 px-3 backdrop-blur-xl md:h-[60px] md:px-6">
            <div className="flex items-center gap-1">
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => router.back()} aria-label="Go back">
                <IconChevronLeft size={16} />
              </button>
              <button className="btn btn-ghost btn-icon btn-sm hidden md:inline-flex" onClick={() => router.forward()} aria-label="Go forward">
                <IconChevronRight size={16} />
              </button>
            </div>
            <Link href="/search" className="ml-1 hidden h-8 flex-1 items-center gap-2 rounded-[4px] border border-white/8 bg-surface px-3 text-[12px] text-faint transition-colors hover:border-white/15 hover:text-muted md:flex md:max-w-[380px]">
              <IconSearch size={14} />
              <span>Search songs, eras, tags…</span>
              <kbd className="ml-auto hidden rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-faint md:block">/</kbd>
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <a
                href="https://cartivault.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm max-md:!hidden"
                title="Open CartiVault"
              >
                <IconLink size={13} /> CartiVault ↗
              </a>
              {me ? <AccountChip /> : <AuthButtons />}
              <button className="btn btn-ghost btn-icon btn-sm md:hidden" onClick={() => setMobileMenu(true)} aria-label="Open menu">
                <IconMenu size={18} />
              </button>
            </div>
          </header>

          <main className="pb-[150px] md:pb-[110px]">
        <div key={pathname} className="page-in">
          {children}
        </div>
      </main>
        </div>
      </div>

      <MiniPlayer />
      <FullPlayer />

      {/* mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/8 bg-coal/95 backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-5">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link key={item.href} href={item.href} className={`flex flex-col items-center gap-1 py-2.5 text-[9.5px] ${active ? "text-bone" : "text-faint"}`}>
                <Icon size={19} className={active ? "text-accent" : ""} />
                {item.label}
              </Link>
            );
          })}
        </div>
        <div className="h-[env(safe-area-inset-bottom)]" />
      </nav>
    </div>
  );
}

function AuthButtons() {
  return (
    <div className="flex items-center gap-1.5">
      <Link href="/login" className="btn btn-ghost btn-sm">Sign in</Link>
      <Link href="/register" className="btn btn-primary btn-sm max-sm:!hidden">Create account</Link>
    </div>
  );
}

function AccountChip({ compact }: { compact?: boolean }) {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  if (!me) {
    return (
      <div className="flex gap-2">
        <Link href="/login" className="btn btn-sm">Sign in</Link>
      </div>
    );
  }
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-full border border-white/10 bg-surface px-2 py-1 text-[12px] hover:border-white/20 ${compact ? "w-full justify-start rounded-[4px] py-2" : ""}`}
      >
        <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-accent/20 text-[10px] font-semibold text-accent">
          {me.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={me.avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            me.username.slice(0, 1).toUpperCase()
          )}
        </span>
        {compact ? (
          <span className="flex flex-col items-start leading-tight">
            <span>{me.displayName || me.username}</span>
            <RoleBadge role={me.role as never} />
          </span>
        ) : (
          <span className="hidden sm:block">{me.displayName || me.username}</span>
        )}
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="pop absolute right-0 z-50 mt-2 w-52 rounded-[5px] border border-white/10 bg-surface p-1.5 shadow-2xl">
            <Link href={`/u/${me.username}`} className="block rounded px-2.5 py-2 text-[12.5px] text-muted hover:bg-white/5 hover:text-bone">
              Profile
            </Link>
            <Link href="/settings" className="block rounded px-2.5 py-2 text-[12.5px] text-muted hover:bg-white/5 hover:text-bone">
              Settings
            </Link>
            {hasAdmin(me.role) ? (
              <Link href="/admin" className="block rounded px-2.5 py-2 text-[12.5px] text-muted hover:bg-white/5 hover:text-bone">
                Admin dashboard
              </Link>
            ) : null}
            <div className="my-1 h-px bg-white/8" />
            <button
              onClick={async () => {
                await logout();
                window.location.href = "/";
              }}
              className="block w-full rounded px-2.5 py-2 text-left text-[12.5px] text-muted hover:bg-white/5 hover:text-bone"
            >
              Sign out
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function hasAdmin(role: string | undefined) {
  return role === "owner" || role === "admin" || role === "moderator" || role === "announcer";
}

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="3" fill="#111114" stroke="rgba(255,255,255,0.14)" />
      <path d="M9 23V9h3l8 7.5V9h3v14h-3l-8-7.5V23z" fill="#ecebe6" />
      <rect x="9" y="25" width="14" height="1.6" fill="#e8452c" />
    </svg>
  );
}
