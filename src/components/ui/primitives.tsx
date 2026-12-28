"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ROLE_LABELS, type Role } from "@/lib/rbac";
import { IconClose } from "./icons";

/* ------------------------------- cover ---------------------------------- */

const GRID_SEEDS = [3, 5, 7, 8, 11, 13];

export function Cover({
  era,
  cover,
  accent,
  size = "md",
  className = "",
}: {
  era: string;
  cover?: string | null;
  accent?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const color = accent || "#d9482b";
  const seed = era.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const lines = GRID_SEEDS[seed % GRID_SEEDS.length];
  const initials = era
    .replace(/\[[^\]]*\]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("");

  if (cover) {
    return (
      <div className={`cover-art ${sizeClass(size)} ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt={`${era} cover`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      </div>
    );
  }

  return (
    <div
      className={`cover-art ${sizeClass(size)} ${className}`}
      style={{ background: `linear-gradient(150deg, ${color}26 0%, #0d0d10 62%), ${color}0f` }}
      aria-label={`${era} artwork`}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full opacity-[0.5]" aria-hidden>
        {Array.from({ length: lines * 3 }).map((_, i) => (
          <line
            key={i}
            x1={-20 + i * (140 / (lines * 3))}
            y1={0}
            x2={-60 + i * (140 / (lines * 3))}
            y2={100}
            stroke={color}
            strokeWidth={i % 3 === 0 ? 1.2 : 0.5}
            opacity={0.25 + ((i * 7) % 5) / 10}
          />
        ))}
      </svg>
      <div className="absolute inset-0 z-[2] flex flex-col justify-between p-[8%]">
        <span className="text-[7px] font-semibold uppercase tracking-[0.2em] text-white/45">CartiFM</span>
        <div>
          <span className="display block text-[26px] leading-[0.9] text-white/90">{initials}</span>
          <span className="mt-1 block truncate text-[8px] font-medium uppercase tracking-[0.14em] text-white/50">{era}</span>
        </div>
      </div>
    </div>
  );
}

function sizeClass(size: "xs" | "sm" | "md" | "lg" | "xl") {
  switch (size) {
    case "xs":
      return "h-9 w-9 rounded-[4px]";
    case "sm":
      return "h-12 w-12 rounded-[6px]";
    case "lg":
      return "h-48 w-48 rounded-[8px]";
    case "xl":
      return "h-[min(52vw,300px)] w-[min(52vw,300px)] rounded-[10px]";
    default:
      return "h-16 w-16 rounded-[6px]";
  }
}

/* ------------------------------- badges --------------------------------- */

export function RoleBadge({ role }: { role: Role | null | undefined }) {
  if (!role) return null;
  const colors: Record<Role, string> = {
    owner: "#e8452c",
    admin: "#c8a25a",
    announcer: "#8c6bb1",
    moderator: "#7f9a86",
    supporter: "#b05c6e",
    veteran: "#8f8f98",
    member: "#6d6d76",
    guest: "#5a5a62",
  };
  return (
    <span className="badge-role" style={{ color: colors[role] }}>
      {ROLE_LABELS[role]}
    </span>
  );
}

export function Tag({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "accent" | "gold" | "moss" }) {
  const cls = tone === "accent" ? "tag tag-accent" : tone === "gold" ? "tag tag-gold" : tone === "moss" ? "tag tag-moss" : "tag";
  return <span className={cls}>{children}</span>;
}

export function tagTone(label: string): "default" | "accent" | "gold" | "moss" {
  const l = label.toLowerCase();
  if (["high quality", "lossless", "full song"].includes(l)) return "moss";
  if (["snippet", "partial", "low quality"].includes(l)) return "gold";
  if (["alternate version", "alternate beat", "demo", "remix", "reference track"].includes(l)) return "accent";
  return "default";
}

/* ------------------------------ structure ------------------------------- */

export function SectionHeader({
  title,
  subtitle,
  href,
  action,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-bone">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-[12px] text-muted">{subtitle}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        {action}
        {href ? (
          <Link href={href} className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted transition-colors hover:text-bone">
            See all
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[6px] border border-dashed border-white/10 px-6 py-8">
      <p className="text-[14px] font-medium text-bone">{title}</p>
      <p className="max-w-[60ch] text-[12.5px] leading-relaxed text-muted">{body}</p>
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = "560px",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  width?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  // Render into <body> so menus and dialogs are never clipped by a page
  // animation, a backdrop filter or a fixed player.
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center p-3 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        className="fade relative max-h-[86dvh] w-full overflow-y-auto overscroll-contain rounded-[8px] border border-white/10 bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6"
        style={{ maxWidth: width }}
      >
        <div className="mb-4 flex items-start justify-between gap-4 sm:mb-5">
          <h3 className="text-[16px] font-semibold text-bone">{title}</h3>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close">
            <IconClose size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Toasts() {
  return null;
}

export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: string; label: string; count?: number }[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="hide-scrollbar flex flex-wrap gap-x-5 border-b border-white/8 sm:gap-x-6">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          onClick={() => onChange(tab.key)}
          className={`relative shrink-0 whitespace-nowrap pb-3 pt-1 text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors sm:text-[12px] sm:tracking-[0.12em] ${
            value === tab.key ? "text-bone" : "text-muted hover:text-bone/80"
          }`}
        >
          {tab.label}
          {typeof tab.count === "number" ? <span className="ml-2 text-[10px] text-faint num">{tab.count}</span> : null}
          {value === tab.key ? <span className="absolute inset-x-0 -bottom-px h-[2px] bg-accent" /> : null}
        </button>
      ))}
    </div>
  );
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function formatLongDuration(seconds: number): string {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h} hr ${m} min` : `${m} min`;
}

export function useDebounced<T>(value: T, delay = 180): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="spin" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}
