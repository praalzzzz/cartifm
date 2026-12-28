"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useFetch, useLocalStorage } from "@/lib/client/hooks";
import { usePlayer } from "@/components/providers";
import { useDebounced } from "@/components/ui/primitives";
import type { EraSummary, Track } from "@/lib/types";
import { TrackList } from "@/components/tracks";
import { ChipRow } from "@/components/cards";
import { Cover, EmptyState, Skeleton, Tag } from "@/components/ui/primitives";
import { IconClose, IconSearch } from "@/components/ui/icons";

const SORTS = [
  { key: "plays", label: "Most played" },
  { key: "recent", label: "Recently added" },
  { key: "title", label: "A–Z" },
  { key: "duration", label: "Longest" },
  { key: "added", label: "Newest leak" },
];

const TAGS = ["Snippet", "Full Song", "Demo", "Alternate Beat", "Remastered", "High Quality", "Low Quality", "Unreleased", "Reference Track"];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 200);
  const [sort, setSort] = useState("plays");
  const [tag, setTag] = useState("");
  const [era, setEra] = useState("");
  const [status, setStatus] = useState("");
  const [allVersions, setAllVersions] = useState(false);
  const [page, setPage] = useState(1);
  const [recent, setRecent] = useLocalStorage<string[]>("cv:recent-searches", []);
  const inputRef = useRef<HTMLInputElement>(null);
  const player = usePlayer();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === "/" && target.tagName !== "INPUT" && target.tagName !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("q");
    if (initial) setQuery(initial);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debounced, sort, tag, era, status, allVersions]);

  const params = new URLSearchParams();
  if (debounced) params.set("q", debounced);
  if (tag) params.set("tag", tag);
  if (era) params.set("era", era);
  if (status) params.set("audioStatus", status);
  if (allVersions) params.set("allVersions", "1");
  params.set("sort", sort);
  params.set("page", String(page));
  params.set("limit", "50");

  const { data: suggestions } = useFetch<{ tracks: Track[]; eras: EraSummary[]; tags: string[] }>(
    debounced && debounced.length > 0 ? `/api/search?q=${encodeURIComponent(debounced)}` : null,
  );
  const { data: erasData } = useFetch<{ eras: EraSummary[] }>("/api/eras");
  const { data, loading } = useFetch<{ tracks: Track[]; total: number; page: number; pages: number }>(`/api/tracks?${params.toString()}`, [
    debounced,
    tag,
    era,
    status,
    sort,
    page,
  ]);

  const tracks = data?.tracks ?? [];
  const busy = loading && !data;
  const hasQuery = debounced.length > 0;

  const eraOptions = useMemo(
    () => [{ key: "", label: "All eras" }, ...(erasData?.eras ?? []).map((item) => ({ key: item.slug, label: item.name }))],
    [erasData],
  );

  const submitSearch = (value: string) => {
    setQuery(value);
    if (value.trim().length > 1) {
      setRecent([value.trim(), ...recent.filter((item) => item !== value.trim())].slice(0, 8));
    }
  };

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow">Search</p>
      <h1 className="display mt-1.5 text-[38px] leading-none text-bone md:text-[46px]">Find a recording</h1>

      <div className="relative mt-5 max-w-[640px]">
        <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submitSearch(query);
          }}
          placeholder="Song, alternate title, era, producer, tag…"
          className="!h-11 !pl-9 !pr-9 !text-[13.5px]"
          aria-label="Search the vault"
          autoComplete="off"
        />
        {query ? (
          <button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint hover:text-bone" onClick={() => setQuery("")} aria-label="Clear search">
            <IconClose size={14} />
          </button>
        ) : null}
      </div>

      {suggestions && (suggestions.tracks.length > 0 || suggestions.eras.length > 0) ? (
        <div className="mt-2 max-w-[640px] rounded-[5px] border border-white/8 bg-surface p-2">
          {suggestions.eras.map((item) => (
            <Link key={item.slug} href={`/eras/${item.slug}`} className="flex items-center gap-2 rounded px-2 py-1.5 text-[12px] text-muted hover:bg-white/5 hover:text-bone">
              <Cover era={item.name} cover={item.cover} accent={item.accent} size="xs" />
              <span>{item.name}</span>
              <span className="ml-auto text-[10px] text-faint">Era</span>
            </Link>
          ))}
          {suggestions.tracks.slice(0, 5).map((track, index) => (
            <button
              key={track.id}
              type="button"
              onClick={() => void player.playQueue(suggestions.tracks, index, "Search")}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-muted hover:bg-white/5 hover:text-bone"
            >
              <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
              <span className="truncate">{track.title}</span>
              <span className="ml-auto shrink-0 text-[10px] text-faint">{track.eraName}</span>
            </button>
          ))}
        </div>
      ) : null}

      {!hasQuery ? (
        <div className="mt-7 grid gap-8 lg:grid-cols-[1fr_260px]">
          <div>
            <p className="eyebrow mb-2">Browse tags</p>
            <div className="flex flex-wrap gap-1.5">
              {TAGS.map((item) => (
                <button key={item} className="chip" data-active={tag === item} onClick={() => setTag(tag === item ? "" : item)}>
                  {item}
                </button>
              ))}
              {status ? (
                <button className="chip" data-active="true" onClick={() => setStatus("")}>
                  {status === "ready" ? "Playable" : status} ✕
                </button>
              ) : null}
            </div>

            <p className="eyebrow mb-2 mt-6">Popular right now</p>
            <div className="rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
              {busy ? (
                <div className="space-y-2 p-2">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))}
                </div>
              ) : (
                <TrackList tracks={tracks.slice(0, 20)} label="Search" virtualize={false} />
              )}
            </div>
          </div>

          <aside>
            <p className="eyebrow mb-2">Recent searches</p>
            {recent.length ? (
              <div className="space-y-1">
                {recent.map((item) => (
                  <div key={item} className="group flex items-center gap-2 rounded px-1.5 py-1 hover:bg-white/5">
                    <button className="min-w-0 flex-1 truncate text-left text-[12px] text-muted hover:text-bone" onClick={() => setQuery(item)}>
                      {item}
                    </button>
                    <button
                      className="text-faint opacity-0 group-hover:opacity-100 hover:text-accent"
                      onClick={() => setRecent(recent.filter((r) => r !== item))}
                      aria-label={`Remove ${item}`}
                    >
                      <IconClose size={11} />
                    </button>
                  </div>
                ))}
                <button className="mt-2 text-[11px] text-faint hover:text-bone" onClick={() => setRecent([])}>
                  Clear history
                </button>
              </div>
            ) : (
              <p className="text-[11.5px] text-muted">Your searches stay in this browser.</p>
            )}
          </aside>
        </div>
      ) : (
        <div className="mt-6">
          <div className="flex flex-wrap items-center gap-3">
            <ChipRow options={SORTS} value={sort} onChange={setSort} />
            <select value={era} onChange={(e) => setEra(e.target.value)} className="!h-8 !w-auto !py-0 !text-[11.5px]" aria-label="Filter by era">
              {eraOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="!h-8 !w-auto !py-0 !text-[11.5px]" aria-label="Filter by availability">
              <option value="">Any availability</option>
              <option value="ready">Playable</option>
              <option value="external_only">Links only</option>
              <option value="unavailable">Unavailable</option>
            </select>
            {tag ? <Tag tone="accent">{tag}</Tag> : null}
            <button
              className="chip"
              data-active={allVersions}
              onClick={() => setAllVersions((v) => !v)}
              title="Show every version of a song, not only the best one"
            >
              All versions
            </button>
          </div>

          <p className="mt-4 text-[11.5px] text-muted">
            {data ? `${data.total.toLocaleString()} results for “${debounced}”` : "Searching…"}
          </p>

          <div className="mt-2 rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
            {busy ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 10 }).map((_, i) => (
                  <Skeleton key={i} className="h-9 w-full" />
                ))}
              </div>
            ) : tracks.length ? (
              <TrackList tracks={tracks} label={`Search: ${debounced}`} />
            ) : (
              <div className="p-4">
                <EmptyState
                  title="Nothing matches that"
                  body="Try a shorter title, an alternate name, a producer or an era name. Typos still match when the title is close."
                />
              </div>
            )}
          </div>

          {data && data.pages > 1 ? (
            <div className="mt-4 flex items-center justify-between">
              <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span className="text-[11px] text-muted num">
                Page {data.page} of {data.pages}
              </span>
              <button className="btn btn-sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
