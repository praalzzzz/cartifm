"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePlayer, useToast, useAuth } from "@/components/providers";
import { api, apiSafe } from "@/lib/client/api";
import type { PlaylistSummary, Track } from "@/lib/types";
import { Cover, Modal, Tag, formatDuration, tagTone } from "@/components/ui/primitives";
import { DownloadDialog } from "@/components/download";
import {
  IconDownload,
  IconFlag,
  IconHeart,
  IconLink,
  IconMore,
  IconPause,
  IconPlay,
  IconPlus,
  IconQueue,
} from "@/components/ui/icons";

export function TrackRow({
  track,
  index,
  context,
  showEra = true,
  showCover = false,
  label,
}: {
  track: Track;
  index: number;
  context: Track[];
  showEra?: boolean;
  showCover?: boolean;
  label?: string;
}) {
  const player = usePlayer();
  const isCurrent = player.current?.id === track.id;
  const playable = track.audioStatus === "ready";
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className={`group row-hover relative grid items-center gap-2 rounded-[3px] px-2 py-[7px] text-[12.5px] md:gap-3 ${
        isCurrent ? "bg-white/[0.06]" : ""
      } ${showCover ? "grid-cols-[22px_36px_1fr_auto] md:grid-cols-[22px_36px_minmax(0,2.2fr)_minmax(0,1fr)_46px_128px_32px]" : "grid-cols-[22px_minmax(0,1fr)_auto] md:grid-cols-[22px_minmax(0,2.4fr)_minmax(0,1fr)_46px_128px_32px]"}`}
      onDoubleClick={() => void player.playQueue(context, index, label ?? "")}
    >
      <div className="flex items-center justify-center">
        <button
          onClick={() => {
            if (isCurrent) void player.toggle();
            else void player.playQueue(context, index, label ?? "");
          }}
          className="relative flex h-5 w-5 items-center justify-center text-faint hover:text-bone"
          aria-label={isCurrent && player.playing ? "Pause" : `Play ${track.title}`}
        >
          <span className={`num text-[10.5px] ${isCurrent ? "text-accent" : "group-hover:opacity-0"}`}>{isCurrent && player.playing ? "♪" : index + 1}</span>
          <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100">
            {isCurrent && player.playing ? <IconPause size={12} /> : <IconPlay size={12} />}
          </span>
        </button>
      </div>

      {showCover ? <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" /> : null}

      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`truncate ${isCurrent ? "text-accent" : "text-bone"}`}>{track.title}</span>
          {!playable ? (
            <span className="tag shrink-0" title="No stream is available for this recording">
              {track.audioStatus === "external_only" ? "Links only" : "No audio"}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1 md:hidden">
          {showEra ? <span className="text-[10px] text-muted">{track.eraName}</span> : null}
          {track.versionLabel ? <span className="text-[10px] text-faint">· {track.versionLabel}</span> : null}
        </div>
      </div>

      {showEra ? (
        <Link href={`/eras/${track.eraSlug}`} className="hidden truncate text-[11.5px] text-muted hover:text-bone md:block">
          {track.eraName}
        </Link>
      ) : (
        <span className="hidden md:block" />
      )}

      <div className="hidden max-h-[44px] flex-wrap gap-1 overflow-hidden md:flex">
        {track.versionLabel ? <Tag tone="accent">{track.versionLabel}</Tag> : null}
        {track.tags.slice(0, 1).map((tag) => (
          <Tag key={tag} tone={tagTone(tag)}>
            {tag}
          </Tag>
        ))}
      </div>

      <span className="hidden text-right text-[10.5px] text-faint num md:block">{formatDuration(track.durationSec)}</span>

      <div className="flex items-center justify-end gap-0.5">
        <button
          className={`hidden text-faint transition-colors hover:text-bone md:block ${player.isLiked(track.id) ? "!text-accent" : ""}`}
          onClick={() => void player.toggleLike(track)}
          aria-label="Like song"
        >
          <IconHeart size={14} filled={player.isLiked(track.id)} />
        </button>
        <button className="text-faint hover:text-bone" onClick={() => setMenuOpen(true)} aria-label="More actions">
          <IconMore size={15} />
        </button>
      </div>

      <TrackMenu track={track} open={menuOpen} onClose={() => setMenuOpen(false)} />
    </div>
  );
}

export function TrackMenu({ track, open, onClose }: { track: Track; open: boolean; onClose: () => void }) {
  const player = usePlayer();
  const { me } = useAuth();
  const { toast } = useToast();
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [showLists, setShowLists] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [lyricsAvailable, setLyricsAvailable] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!open) {
      setShowLists(false);
      return;
    }
    if (me && playlists === null) {
      void apiSafe<{ playlists: PlaylistSummary[] }>("/api/playlists").then((data) => setPlaylists(data?.playlists ?? []));
    }
    if (track.audioStatus === "ready") {
      void apiSafe<{ lyrics: { lines: unknown[] } | null }>(`/api/lyrics/${track.id}`).then((data) => {
        setLyricsAvailable(Boolean(data?.lyrics && data.lyrics.lines.length > 0));
      });
    }
  }, [open, me, playlists, track.id, track.audioStatus]);

  return (
    <>
      <Modal open={open} onClose={onClose} title={track.title} width="420px">
        <div className="space-y-1">
          <MenuItem
            icon={<IconQueue size={14} />}
            label="Add to queue"
            onClick={() => {
              player.addToQueue([track]);
              onClose();
            }}
          />
          <MenuItem
            icon={<IconPlus size={14} />}
            label="Add to playlist"
            onClick={() => setShowLists(true)}
          />
          <MenuItem
            icon={<IconHeart size={14} filled={player.isLiked(track.id)} />}
            label={player.isLiked(track.id) ? "Remove from Liked Songs" : "Save to Liked Songs"}
            onClick={() => {
              void player.toggleLike(track);
              onClose();
            }}
          />
          <MenuItem
            icon={<IconLink size={14} />}
            label="Copy link"
            onClick={() => {
              void navigator.clipboard.writeText(`${window.location.origin}/?track=${track.id}`);
              toast("Link copied.", "success");
              onClose();
            }}
          />
          {track.audioStatus === "ready" ? (
            <MenuItem
              icon={<IconDownload size={14} />}
              label="Download audio…"
              onClick={() => {
                setDownloadOpen(true);
                onClose();
              }}
            />
          ) : null}
          <MenuItem
            icon={<IconFlag size={14} />}
            label="Report a problem"
            onClick={() => {
              setReportOpen(true);
              onClose();
            }}
          />
        </div>

        {showLists ? (
          <div className="mt-4 border-t border-white/8 pt-3">
            <p className="eyebrow mb-2">Your playlists</p>
            {!me ? (
              <p className="text-[12px] text-muted">
                <Link href="/login" className="link">
                  Sign in
                </Link>{" "}
                to add songs to playlists.
              </p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {playlists?.length ? (
                  playlists.map((playlist) => (
                    <button
                      key={playlist.id}
                      className="flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-[12.5px] text-muted hover:bg-white/5 hover:text-bone"
                      onClick={async () => {
                        await api(`/api/playlists/${playlist.id}/items`, { method: "POST", json: { songId: track.id } });
                        toast(`Added to ${playlist.name}.`, "success");
                        onClose();
                      }}
                    >
                      <Cover era={playlist.name} cover={playlist.coverPath} size="xs" />
                      <span className="truncate">{playlist.name}</span>
                      <span className="ml-auto text-[10px] text-faint num">{playlist.trackCount}</span>
                    </button>
                  ))
                ) : (
                  <p className="text-[12px] text-muted">
                    No playlists yet.{" "}
                    <Link href="/playlists" className="link">
                      Create one
                    </Link>
                    .
                  </p>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <DownloadDialog
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        title={track.title}
        subtitle={`${track.artist || "Playboi Carti"} · ${track.eraName}${track.versionLabel ? ` · ${track.versionLabel}` : ""}`}
        baseUrl={`/api/download/${track.id}`}
        lyricsAvailable={lyricsAvailable}
      />

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Report a problem" width="440px">
        <p className="mb-3 text-[12px] text-muted">
          Reports go to moderators. Describe a broken link, wrong metadata or a duplicate.
        </p>
        <textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What is wrong with this recording?" />
        <div className="mt-3 flex justify-end">
          <button
            className="btn btn-primary btn-sm"
            disabled={reason.trim().length < 5}
            onClick={async () => {
              await apiSafe("/api/reports", { method: "POST", json: { targetType: "song", targetId: String(track.id), reason } });
              toast("Report sent to moderators.", "success");
              setReason("");
              setReportOpen(false);
            }}
          >
            Send report
          </button>
        </div>
      </Modal>
    </>
  );
}

function MenuItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 rounded px-2 py-2 text-left text-[12.5px] text-muted hover:bg-white/5 hover:text-bone">
      {icon}
      {label}
    </button>
  );
}

export function TrackList({
  tracks,
  context,
  label,
  showEra = true,
  showCover = false,
  virtualize = false,
  height = 520,
}: {
  tracks: Track[];
  context?: Track[];
  label?: string;
  showEra?: boolean;
  showCover?: boolean;
  virtualize?: boolean;
  height?: number;
}) {
  const list = context ?? tracks;
  const [scrollTop, setScrollTop] = useState(0);
  const rowHeight = 54;
  const containerRef = useRef<HTMLDivElement>(null);

  if (!tracks.length) return null;

  if (!virtualize || tracks.length < 80) {
    return (
      <div>
        {tracks.map((track, index) => (
          <TrackRow key={track.id} track={track} index={index} context={list} showEra={showEra} showCover={showCover} label={label} />
        ))}
      </div>
    );
  }

  const visibleCount = Math.ceil(height / rowHeight) + 6;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 3);
  const end = Math.min(tracks.length, start + visibleCount);

  return (
    <div
      ref={containerRef}
      className="overflow-y-auto"
      style={{ height }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: tracks.length * rowHeight, position: "relative" }}>
        <div style={{ position: "absolute", top: start * rowHeight, left: 0, right: 0 }}>
          {tracks.slice(start, end).map((track, i) => (
            <TrackRow key={track.id} track={track} index={start + i} context={list} showEra={showEra} showCover={showCover} label={label} />
          ))}
        </div>
      </div>
    </div>
  );
}
