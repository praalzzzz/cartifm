"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePlayer } from "@/components/providers";
import { AudioPanel } from "@/components/player/AudioPanel";
import { LyricsPanel } from "@/components/player/LyricsPanel";
import { Cover, EmptyState, Tag, formatDuration, Spinner } from "@/components/ui/primitives";
import { apiSafe } from "@/lib/client/api";
import type { Track } from "@/lib/types";
import {
  IconChevronLeft,
  IconCollapse,
  IconHeart,
  IconInfo,
  IconLyrics,
  IconMore,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconSettings,
  IconShuffle,
  IconVolume,
  IconWave,
} from "@/components/ui/icons";

type Panel = "queue" | "lyrics" | "audio" | "info";

export function FullPlayer() {
  const player = usePlayer();
  const { current, expanded, setExpanded } = player;
  const [panel, setPanel] = useState<Panel | null>("lyrics");
  const [versions, setVersions] = useState<Track[] | null>(null);
  const touchStart = useRef<number | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded || !current) return;
    setVersions(null);
    void apiSafe<{ versions: Track[] }>(`/api/tracks/${current.id}/versions`).then((data) => setVersions(data?.versions ?? []));
  }, [expanded, current?.id]);

  if (!expanded || !current) return null;

  const accent = current.accent || "#e8452e";
  const progress = player.duration ? Math.min(100, (player.position / player.duration) * 100) : 0;

  const switchVersion = async (version: Track) => {
    const newQueue = [...player.queue];
    newQueue[player.index] = version;
    await player.playQueue(newQueue, player.index, player.contextLabel);
  };

  return createPortal(
    <div
      className="player-in fixed inset-0 z-[75] flex h-[100dvh] w-full flex-col overflow-hidden bg-ink"
      style={{ ["--ambient" as string]: hexToRgb(accent) }}
    >
      <div className="player-ambient" />
      <div className="absolute inset-0 bg-ink/40" />

      <div className="relative z-10 flex h-full min-h-0 flex-col">
        <header
          className="flex h-[58px] shrink-0 items-center gap-3 px-4 md:px-8"
          onTouchStart={(e) => {
            touchStart.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            // Swipe down on the header only, so scrolling lyrics never closes the player.
            if (touchStart.current != null && e.changedTouches[0].clientY - touchStart.current > 90) setExpanded(false);
            touchStart.current = null;
          }}
        >
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setExpanded(false)} aria-label="Close player">
            <IconCollapse size={17} />
          </button>
          <div className="min-w-0">
            <p className="eyebrow">Now playing</p>
            <p className="truncate text-[12px] text-muted">{player.contextLabel || current.eraName}</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button
              className={`btn btn-ghost btn-sm ${panel === "lyrics" ? "text-bone" : "text-muted"}`}
              onClick={() => setPanel(panel === "lyrics" ? null : "lyrics")}
            >
              <IconLyrics size={15} /> <span className="hidden sm:inline">Lyrics</span>
            </button>
            <button
              className={`btn btn-ghost btn-sm ${panel === "queue" ? "text-bone" : "text-muted"}`}
              onClick={() => setPanel(panel === "queue" ? null : "queue")}
            >
              <IconQueue size={15} /> <span className="hidden sm:inline">Queue</span>
            </button>
            <button
              className={`btn btn-ghost btn-sm ${panel === "audio" ? "text-bone" : "text-muted"}`}
              onClick={() => setPanel(panel === "audio" ? null : "audio")}
            >
              <IconSettings size={15} /> <span className="hidden md:inline">Audio</span>
            </button>
            <button
              className={`btn btn-ghost btn-icon btn-sm ${panel === "info" ? "text-bone" : "text-muted"}`}
              onClick={() => setPanel(panel === "info" ? null : "info")}
              aria-label="Track details"
            >
              <IconInfo size={15} />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pb-6 md:flex-row md:gap-10 md:overflow-hidden md:px-10 lg:px-16">
          <div className={`${panel ? "hidden md:flex" : "flex"} flex-col items-center justify-center gap-6 md:w-[46%] ${panel ? "md:items-start" : "md:items-center"}`}>
            <Cover era={current.eraName} cover={current.cover} accent={current.accent} size="xl" className="shadow-[0_40px_80px_-40px_rgba(0,0,0,0.9)]" />
            <div className="w-full max-w-[420px]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="display text-[34px] leading-[0.95] text-bone md:text-[42px]">{current.title}</h1>
                  <p className="mt-2 text-[12.5px] text-muted">
                    <span className="text-bone/80">{current.artist || "Playboi Carti"}</span>
                    <span className="divider-dot" />
                    {current.eraName}
                  </p>
                </div>
                <button
                  className={`btn btn-ghost btn-icon ${player.isLiked(current.id) ? "text-accent" : "text-muted"}`}
                  onClick={() => void player.toggleLike(current)}
                  aria-label="Like"
                >
                  <IconHeart size={18} filled={player.isLiked(current.id)} />
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {current.versionLabel ? <Tag tone="accent">{current.versionLabel}</Tag> : null}
                {current.quality ? <Tag tone="moss">{current.quality}</Tag> : null}
                {current.availability ? <Tag tone="gold">{current.availability}</Tag> : null}
                {current.tags?.slice(0, 3).map((tag) => (
                  <Tag key={tag}>{tag}</Tag>
                ))}
              </div>

              <div className="mt-5">
                <div
                  className="group relative h-[3px] cursor-pointer rounded-full bg-white/15 transition-[height] hover:h-[5px]"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (player.duration) player.seek(((e.clientX - rect.left) / rect.width) * player.duration);
                  }}
                >
                  <div className="absolute inset-y-0 left-0 rounded-full bg-bone transition-[width] duration-1000 ease-linear group-hover:bg-accent" style={{ width: `${progress}%` }} />
                  <div className="absolute -top-[3px] h-[9px] w-[9px] -translate-x-1/2 rounded-full bg-bone opacity-0 transition-opacity group-hover:opacity-100" style={{ left: `${progress}%` }} />
                </div>
                <div className="mt-2 flex justify-between text-[10.5px] text-faint num">
                  <span>{formatDuration(player.position)}</span>
                  <span>{player.loading ? <Spinner size={10} /> : formatDuration(player.duration || current.durationSec)}</span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <button className={`btn btn-ghost btn-icon btn-sm ${player.shuffle ? "text-accent" : "text-muted"}`} onClick={() => player.setShuffle(!player.shuffle)} aria-label="Shuffle">
                  <IconShuffle size={16} />
                </button>
                <div className="flex items-center gap-3">
                  <button className="btn btn-ghost btn-icon" onClick={() => void player.prev()} aria-label="Previous">
                    <IconPrev size={20} />
                  </button>
                  <button
                    className={`play-fab h-[58px] w-[58px] ${player.playing ? "playing" : ""}`}
                    onClick={() => void player.toggle()}
                    aria-label={player.playing ? "Pause" : "Play"}
                  >
                    {player.loading ? <Spinner size={20} /> : player.playing ? <IconPause size={22} /> : <IconPlay size={22} className="translate-x-[1px]" />}
                  </button>
                  <button className="btn btn-ghost btn-icon" onClick={() => void player.next()} aria-label="Next">
                    <IconNext size={20} />
                  </button>
                </div>
                <button
                  className={`btn btn-ghost btn-icon btn-sm ${player.repeat !== "off" ? "text-accent" : "text-muted"}`}
                  onClick={() => player.setRepeat(player.repeat === "off" ? "all" : player.repeat === "all" ? "one" : "off")}
                  aria-label="Repeat"
                >
                  <IconRepeat size={16} one={player.repeat === "one"} />
                </button>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button className="btn btn-ghost btn-icon btn-sm" onClick={player.toggleMute} aria-label="Mute">
                  <IconVolume size={15} muted={player.settings.muted || player.settings.volume === 0} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={player.settings.muted ? 0 : player.settings.volume}
                  onChange={(e) => player.setVolume(Number(e.target.value))}
                  className="flex-1"
                  aria-label="Volume"
                />
                <button className="btn btn-ghost btn-sm text-muted" onClick={() => setPanel("info")}>
                  <IconWave size={14} />
                  {current.quality ?? "Source"}
                </button>
              </div>

              {versions && versions.length > 1 ? (
                <div className="mt-4 rounded-[4px] border border-white/8 p-2.5">
                  <p className="eyebrow mb-2">Versions of this recording</p>
                  <div className="flex flex-wrap gap-1.5">
                    {versions.map((version) => (
                      <button
                        key={version.id}
                        className="chip"
                        data-active={version.id === current.id}
                        onClick={() => void switchVersion(version)}
                      >
                        {version.versionLabel || "Original"}
                        <span className="text-[9.5px] opacity-60">{formatDuration(version.durationSec)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {player.error ? (
                <p className="mt-3 rounded-[4px] border border-accent/30 bg-accent/8 px-3 py-2 text-[11.5px] text-accent-soft">{player.error}</p>
              ) : null}
            </div>
          </div>

          <div className={`${panel ? "flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]" : "hidden min-h-0 flex-1 md:flex md:flex-col"}`}>
            {panel ? (
              <div className="flex min-h-0 flex-1 flex-col rounded-[6px] border border-white/8 bg-coal/60 backdrop-blur-xl">
                <div className="flex shrink-0 items-center gap-1 border-b border-white/8 px-3 py-2">
                  {(
                    [
                      { key: "queue", label: "Queue", icon: IconQueue },
                      { key: "lyrics", label: "Lyrics", icon: IconLyrics },
                      { key: "audio", label: "Audio", icon: IconSettings },
                      { key: "info", label: "Details", icon: IconInfo },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setPanel(tab.key)}
                      className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11.5px] ${panel === tab.key ? "bg-white/8 text-bone" : "text-muted hover:text-bone"}`}
                    >
                      <tab.icon size={13} /> {tab.label}
                    </button>
                  ))}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {panel === "queue" ? <QueueView /> : null}
                  {panel === "lyrics" ? <LyricsPanel trackId={current.id} onSeek={player.seek} /> : null}
                  {panel === "audio" ? <AudioPanel compact /> : null}
                  {panel === "info" ? <TrackInfo track={current} /> : null}
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-[6px] border border-white/8 bg-coal/40 p-8 text-center">
                <div>
                  <p className="display text-[26px] text-bone/80">{current.eraName}</p>
                  <p className="mt-1 text-[11.5px] text-muted">Open the queue, lyrics, audio settings or track details.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function QueueView() {
  const { queue, index, playQueue, removeFromQueue, clearQueue, contextLabel } = usePlayer();
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="eyebrow">Playing from {contextLabel || "queue"}</p>
        <button className="text-[11px] text-muted hover:text-bone" onClick={clearQueue}>
          Clear
        </button>
      </div>
      {queue.length === 0 ? (
        <EmptyState title="The queue is empty" body="Play an era, playlist or DJ session to fill it." />
      ) : (
        <ol className="space-y-0.5">
          {queue.map((track, i) => (
            <li
              key={`${track.id}-${i}`}
              className={`row-hover group flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 ${i === index ? "bg-white/8" : ""}`}
            >
              <span className="w-5 text-right text-[10.5px] text-faint num">{i === index ? "▶" : i + 1}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => void playQueue(queue, i, contextLabel)}>
                <span className="block truncate text-[12.5px] text-bone">{track.title}</span>
                <span className="block truncate text-[10.5px] text-muted">
                  {track.eraName} {track.versionLabel ? `· ${track.versionLabel}` : ""}
                </span>
              </button>
              <span className="text-[10px] text-faint num">{formatDuration(track.durationSec)}</span>
              <button className="text-faint opacity-0 transition-opacity group-hover:opacity-100 hover:text-accent" onClick={() => removeFromQueue(i)} aria-label="Remove from queue">
                <IconMore size={14} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function TrackInfo({ track }: { track: Track }) {
  const { playableInfo } = usePlayer();
  return (
    <div className="space-y-4 text-[12px]">
      <div>
        <p className="eyebrow mb-1">Era</p>
        <p className="text-bone">{track.eraName}</p>
      </div>
      {track.producers.length ? (
        <div>
          <p className="eyebrow mb-1">Producers</p>
          <p className="text-bone">{track.producers.join(", ")}</p>
        </div>
      ) : null}
      {track.features.length ? (
        <div>
          <p className="eyebrow mb-1">Features</p>
          <p className="text-bone">{track.features.join(", ")}</p>
        </div>
      ) : null}
      {track.aliases.length ? (
        <div>
          <p className="eyebrow mb-1">Also known as</p>
          <p className="text-muted">{track.aliases.join(" · ")}</p>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="eyebrow mb-1">Quality</p>
          <p className="text-bone">{track.quality ?? "Unknown"}</p>
        </div>
        <div>
          <p className="eyebrow mb-1">Availability</p>
          <p className="text-bone">{track.availability ?? "Unknown"}</p>
        </div>
        <div>
          <p className="eyebrow mb-1">Leaked</p>
          <p className="text-bone">{track.leakDate ?? "—"}</p>
        </div>
        <div>
          <p className="eyebrow mb-1">Recorded</p>
          <p className="text-bone">{track.fileDate ?? "—"}</p>
        </div>
      </div>
      <div>
        <p className="eyebrow mb-1">Source</p>
        <p className="text-muted">
          {playableInfo?.selectedSource === "tracker2" ? "Tracker 2 (CTH)" : playableInfo?.selectedSource === "tracker1" ? "Tracker 1" : "No audio source"}
          {playableInfo?.sources.length && playableInfo.sources.length > 1 ? " · fallback source available" : ""}
        </p>
      </div>
      {track.notes ? (
        <div>
          <p className="eyebrow mb-1">Tracker notes</p>
          <p className="whitespace-pre-line text-[11.5px] leading-relaxed text-muted">{track.notes}</p>
        </div>
      ) : null}
      {playableInfo?.externalLinks.length ? (
        <div>
          <p className="eyebrow mb-1">Source links</p>
          <ul className="space-y-1">
            {playableInfo.externalLinks.slice(0, 5).map((link) => (
              <li key={link.url}>
                <a href={link.url} target="_blank" rel="noreferrer noopener" className="link break-all text-[11px] text-muted">
                  {link.url}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="border-t border-white/8 pt-3 text-[10.5px] leading-relaxed text-faint">
        Audio is streamed from external sources. CARTIFM does not host or permanently store externally streamed audio.
      </p>
    </div>
  );
}

function hexToRgb(hex: string): string {
  const clean = hex.replace("#", "");
  const value = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(value, 16);
  if (Number.isNaN(num)) return "232 69 44";
  return `${(num >> 16) & 255} ${(num >> 8) & 255} ${num & 255}`;
}
