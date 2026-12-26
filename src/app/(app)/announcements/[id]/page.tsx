"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useFetch } from "@/lib/client/hooks";
import { RoleBadge, Skeleton, Tag } from "@/components/ui/primitives";

interface AnnouncementDetail {
  announcement: {
    id: number;
    title: string;
    body: string;
    category: string;
    priority: string;
    pinned: number;
    cover_path: string | null;
    publish_at: string;
    expires_at: string | null;
    author_name: string | null;
    author_role: string | null;
  };
}

export default function AnnouncementPage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error } = useFetch<AnnouncementDetail>(`/api/announcements/${id}`);

  if (loading) {
    return (
      <div className="mx-auto max-w-[760px] px-4 py-10 md:px-8">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-4 h-10 w-3/4" />
        <Skeleton className="mt-6 h-40 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[760px] px-4 py-16 md:px-8">
        <p className="text-[14px] text-bone">{error ?? "This announcement is not available."}</p>
        <Link href="/announcements" className="btn btn-sm mt-4">
          All announcements
        </Link>
      </div>
    );
  }

  const item = data.announcement;
  return (
    <article className="mx-auto max-w-[760px] px-4 py-10 md:px-8">
      <Link href="/announcements" className="eyebrow hover:text-bone">
        ← Announcements
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <Tag tone={item.category === "Important" ? "accent" : "gold"}>{item.category}</Tag>
        {item.pinned ? <Tag tone="moss">Pinned</Tag> : null}
      </div>
      <h1 className="display mt-3 text-[38px] leading-[0.98] text-bone md:text-[48px]">{item.title}</h1>
      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
        {item.author_name ?? "CARTIFM"} <RoleBadge role={item.author_role as never} /> ·{" "}
        {new Date(item.publish_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
      </p>
      {item.cover_path ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.cover_path} alt="" className="mt-6 w-full rounded-[4px] border border-white/10" />
      ) : null}
      <div className="mt-6 whitespace-pre-line text-[13.5px] leading-[1.75] text-bone/90">{item.body}</div>
      {item.expires_at ? <p className="mt-6 text-[10.5px] text-faint">This announcement expires {new Date(item.expires_at).toLocaleDateString()}.</p> : null}
    </article>
  );
}
