"use client";

import Link from "next/link";
import { useFetch } from "@/lib/client/hooks";
import type { Announcement } from "@/lib/types";
import { EmptyState, RoleBadge, Skeleton, Tag } from "@/components/ui/primitives";

const CATEGORIES = ["All", "Important", "New Music", "Tracker Update", "Event", "Community", "Platform Update", "News"];

export default function AnnouncementsPage() {
  const { data, loading } = useFetch<{ announcements: Announcement[]; canWrite: boolean }>("/api/announcements");
  const items = data?.announcements ?? [];

  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex items-end justify-between">
        <div>
          <p className="eyebrow">From the team</p>
          <h1 className="display mt-2 text-[42px] leading-none text-bone">Announcements</h1>
        </div>
        {data?.canWrite ? (
          <Link href="/admin?tab=announcements" className="btn btn-primary btn-sm">
            New announcement
          </Link>
        ) : null}
      </div>

      <div className="mt-6 space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full" />)
        ) : items.length ? (
          items.map((item) => (
            <Link
              key={item.id}
              href={`/announcements/${item.id}`}
              className="block rounded-[6px] border border-white/8 bg-surface/40 p-4 transition-colors hover:border-white/16"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <Tag tone={item.category === "Important" ? "accent" : item.category === "New Music" ? "gold" : "default"}>{item.category}</Tag>
                {item.pinned ? <Tag tone="moss">Pinned</Tag> : null}
                {item.priority === "high" || item.priority === "critical" ? <Tag tone="accent">{item.priority}</Tag> : null}
                {!item.read ? <Tag>Unread</Tag> : null}
              </div>
              <h2 className="mt-2 text-[16px] font-medium text-bone">{item.title}</h2>
              <p className="mt-1 line-clamp-2 max-w-[80ch] text-[12px] leading-relaxed text-muted">{item.body}</p>
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px] text-faint">
                {item.authorName ?? "CARTIFM team"} <RoleBadge role={item.authorRole} /> ·{" "}
                {new Date(item.publishAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
              </p>
            </Link>
          ))
        ) : (
          <EmptyState
            title="No announcements yet"
            body="Owners, admins and announcers publish news from the admin dashboard. It appears here and on the home page."
          />
        )}
      </div>

      <p className="mt-6 text-[10.5px] text-faint">Categories used by the team: {CATEGORIES.slice(1).join(", ")}.</p>
    </div>
  );
}
