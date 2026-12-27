"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import type { EraSummary, Track } from "@/lib/types";
import { TrackList } from "@/components/tracks";
import { EraCard } from "@/components/cards";
import { Cover, Skeleton, Tag, formatLongDuration } from "@/components/ui/primitives";
import { DownloadDialog } from "@/components/download";
import {
  IconCheck,
  IconDownload,
  IconHeart,
  IconPlay,
  IconShuffle,
  IconSpark,
} from "@/components/ui/icons";

interface EraResponse {
  era: { id: number; slug: string; name: string; description: string; periodStart: string | null; periodEnd: string | null; accent: string; cover: string | null };
  tracks: Track[];
  total: number;
  top: Track[];
  related: EraSummary[];
  favorited: boolean;
  lyricsCount: number;
}

const SORTS = [
  { key: "era", label: "Tracklist" },
  { key: "plays", label: "Popular" },
  { key: "title", label: "A–Z" },
  { key: "duration", label: "Longest" },
  { key: "added", label: "Newest leak" },
];


export default function EraPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [sort, setSort] = useState("era");
  const [allVersions, setAllVersions] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const { data, loading, reload } = useFetch<EraResponse>(
    `/api/eras/${slug}?sort=${sort}&limit=500${allVersions ? "&allVersions=1" : ""}`,
    [sort, allVersions],
  );
  const { me } = useAuth();
  const { toast } = useToast();
  const player = usePlayer();
  const [favorited, setFavorited] = useState<boolean | null>(null);

  const tracks = useMemo(() => data?.tracks ?? [], [data]);
  const playable = tracks.filter((t) => t.audioStatus === "ready");
  const duration = tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0);
  const isFav = favorited ?? data?.favorited ?? false;

  if (loading || !data) {
    return (
      <div className="px-4 py-8 md:px-8">
        <Skeleton className="h-40 w-full" />
        <div className="mt-6 space-y-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const { era, related, top } = data;

  const toggleFavorite = async () => {
    if (!me) {
      toast("Sign in to add eras to your library.", "info");
      return;
    }
    const res = await apiSafe<{ favorited: boolean }>("/api/community", { method: "POST", json: { action: "favorite-era", eraId: era.id } });
    if (res) {
      setFavorited(res.favorited);
      toast(res.favorited ? `${era.name} added to your library.` : `${era.name} removed from your library.`, "success");
    }
  };

  const exportMetadata = () => {
    const payload = {
      era: era.name,
      period: era.periodStart ? `${era.periodStart}–${era.periodEnd ?? ""}` : null,
      exportedAt: new Date().toISOString(),
      tracks: tracks.map((track) => ({
        title: track.title,
        version: track.versionLabel,
        duration: track.durationSec,
        quality: track.quality,
        availability: track.availability,
        producers: track.producers,
        features: track.features,
        tags: track.tags,
        leakDate: track.leakDate,
        source: track.audioStatus,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${era.slug}-metadata.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ ["--ambient" as string]: hexToRgb(era.accent) }}>
      <section className="relative overflow-hidden border-b border-white/8">
        <div className="ambient" />
        <div className="relative z-10 flex flex-col gap-6 px-4 pb-8 pt-8 md:flex-row md:items-end md:px-8 md:pb-10 md:pt-12">
          <Cover era={era.name} cover={era.cover} accent={era.accent} size="lg" className="!h-[180px] !w-[180px] md:!h-[220px] md:!w-[220px]" />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">
              Era {era.periodStart ? `· ${era.periodStart}${era.periodEnd && era.periodEnd !== era.periodStart ? `–${era.periodEnd}` : ""}` : ""}
            </p>
            <h1 className="display mt-2 text-[44px] leading-[0.92] text-bone md:text-[66px]">{era.name}</h1>
            {era.description ? <p className="mt-3 max-w-[70ch] text-[12.5px] leading-relaxed text-muted">{era.description}</p> : null}
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
              <span className="text-bone num">{tracks.length}</span> recordings
              <span className="text-faint">·</span>
              <span className="text-bone num">{playable.length}</span> playable
              <span className="text-faint">·</span>
              {formatLongDuration(duration)}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button className="btn btn-primary" disabled={!playable.length} onClick={() => void player.playQueue(playable, 0, era.name)}>
                <IconPlay size={13} /> Play
              </button>
              <button
                className="btn"
                disabled={!playable.length}
                onClick={() => {
                  const shuffled = [...playable].sort(() => Math.random() - 0.5);
                  player.setShuffle(true);
                  void player.playQueue(shuffled, 0, era.name);
                }}
              >
                <IconShuffle size={13} /> Shuffle
              </button>
              <button className={`btn ${isFav ? "text-accent" : ""}`} onClick={toggleFavorite}>
                {isFav ? <IconCheck size={13} /> : <IconHeart size={13} />} {isFav ? "In library" : "Add to library"}
              </button>
              <button className="btn btn-primary" onClick={() => setDownloadOpen(true)}>
                <IconDownload size={13} /> Download era
              </button>
              <button className="btn" onClick={exportMetadata}>
                <IconDownload size={13} /> Export metadata
              </button>
              <button className="btn" onClick={() => void player.playQueue(playable.slice(0, 30), 0, `${era.name} mix`)} disabled={!playable.length}>
                <IconSpark size={13} /> Start a mix
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-8 px-4 py-7 md:px-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="hide-scrollbar flex gap-1.5 overflow-x-auto">
              {SORTS.map((option) => (
                <button key={option.key} className="chip" data-active={sort === option.key} onClick={() => setSort(option.key)}>
                  {option.label}
                </button>
              ))}
            </div>
            <div className="hide-scrollbar flex gap-1.5 overflow-x-auto">
              <button
                className="chip"
                data-active={allVersions}
                onClick={() => setAllVersions((v) => !v)}
                title="Show every leaked version of a song, not only the best one"
              >
                All versions
              </button>
            </div>
          </div>

          <div className="mb-2 grid grid-cols-[22px_minmax(0,2.4fr)_minmax(0,1fr)_70px_auto_32px] gap-2 px-2 md:gap-3">
            <span className="eyebrow">#</span>
            <span className="eyebrow">Title</span>
            <span className="eyebrow hidden md:block">Version</span>
            <span className="eyebrow text-right">Time</span>
            <span />
            <span />
          </div>
          <div className="rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
            <TrackList tracks={tracks} context={tracks} label={era.name} showEra={false} virtualize height={680} />
          </div>
          {!tracks.length ? <p className="mt-4 text-[12px] text-muted">No recordings match this filter.</p> : null}

          <p className="mt-4 text-[10.5px] leading-relaxed text-faint">
            Only recordings with a working audio source are listed. Audio is streamed from external sources, and every download is tagged with metadata.
          </p>
        </div>

        <aside className="space-y-6">
          {top.length ? (
            <section>
              <p className="eyebrow mb-2">Most popular here</p>
              <ol className="space-y-1.5">
                {top.map((track, i) => (
                  <li key={track.id}>
                    <button
                      className="row-hover flex w-full items-center gap-2 rounded px-1 py-1 text-left"
                      onClick={() => void player.playQueue(top, i, era.name)}
                    >
                      <span className="w-4 text-[10.5px] text-faint num">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] text-bone">{track.title}</span>
                        <span className="block truncate text-[10px] text-muted">{track.versionLabel ?? "Original"}</span>
                      </span>
                      <span className="text-[10px] text-faint num">{track.playCount > 0 ? `${track.playCount} plays` : "—"}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section>
            <p className="eyebrow mb-2">Related eras</p>
            <div className="grid grid-cols-2 gap-3">
              {related.map((item) => (
                <EraCard key={item.id} era={item} size="lg" />
              ))}
            </div>
          </section>

          <section className="rounded-[5px] border border-white/8 p-3">
            <p className="eyebrow mb-2">Sources</p>
            <p className="text-[11px] leading-relaxed text-muted">
              Metadata and links come from the two community trackers. Both are merged per recording, with a preferred source and automatic fallback.
            </p>
            <Link href="/settings#transparency" className="mt-2 inline-block text-[11px] text-bone underline decoration-white/20 underline-offset-4">
              How audio is handled
            </Link>
          </section>
        </aside>
      </div>

      <DownloadDialog
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        title={era.name}
        subtitle={`${playable.length} playable recordings${data.lyricsCount ? ` · ${data.lyricsCount} with lyrics` : ""}`}
        baseUrl={`/api/download/era/${era.slug}`}
        lyricsAvailable={data.lyricsCount > 0}
        kind="era"
      />
    </div>
  );
}

function hexToRgb(hex: string): string {
  const clean = hex.replace("#", "");
  const num = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  if (Number.isNaN(num)) return "217 72 43";
  return `${(num >> 16) & 255} ${(num >> 8) & 255} ${num & 255}`;
}
