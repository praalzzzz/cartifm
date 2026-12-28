"use client";

import { usePlayer } from "@/components/providers";
import { Cover } from "@/components/ui/primitives";
import {
  IconExpand,
  IconHeart,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconShuffle,
  IconVolume,
} from "@/components/ui/icons";
import { formatDuration } from "@/components/ui/primitives";

export function MiniPlayer() {
  const player = usePlayer();
  const { current, playing, position, duration, settings } = player;

  if (!current) return null;
  const progress = duration ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <div className="mini-rise fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-50 md:bottom-0 md:left-[var(--sidebar)]">
      <div className="border-t border-white/10 bg-coal/95 backdrop-blur-xl">
        <div className="group relative h-[3px] w-full cursor-pointer bg-white/10" onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (duration) player.seek(((e.clientX - rect.left) / rect.width) * duration);
        }}>
          <div className="pointer-events-none absolute inset-y-0 left-0 bg-bone transition-[width] duration-1000 ease-linear group-hover:bg-accent" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex h-[60px] items-center gap-2 px-2 md:h-[74px] md:gap-4 md:px-4">
          <button
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left md:max-w-[300px]"
            onClick={() => player.setExpanded(true)}
            aria-label="Open player"
          >
            <span className="relative">
              <Cover era={current.eraName} cover={current.cover} accent={current.accent} size="sm" className={playing ? "mini-cover-playing" : ""} />
              {playing ? (
                <span className="pointer-events-none absolute inset-x-0 bottom-1 z-[3] flex h-3 items-end justify-center gap-[2px]">
                  {[0, 1, 2].map((bar) => (
                    <span key={bar} className="eq-bar w-[2px] rounded-full bg-white shadow" style={{ animationDelay: `${bar * 130}ms` }} />
                  ))}
                </span>
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[12.5px] font-medium text-bone">{current.title}</span>
              <span className="block truncate text-[10.5px] text-muted">
                {current.eraName}
                {current.versionLabel ? <span className="text-faint"> · {current.versionLabel}</span> : null}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-0.5 md:hidden">
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => void player.toggle()} aria-label={playing ? "Pause" : "Play"}>
              {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
            </button>
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => void player.next()} aria-label="Next">
              <IconNext size={16} />
            </button>
          </div>

          <div className="hidden flex-1 flex-col items-center gap-1 md:flex">
            <div className="flex items-center gap-1">
              <button className={`btn btn-ghost btn-icon btn-sm ${player.shuffle ? "text-accent" : ""}`} onClick={() => player.setShuffle(!player.shuffle)} aria-label="Shuffle">
                <IconShuffle size={14} />
              </button>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => void player.prev()} aria-label="Previous">
                <IconPrev size={15} />
              </button>
              <button
                className="btn btn-icon btn-sm !h-9 !w-9 rounded-full bg-bone text-ink transition-transform hover:scale-105 hover:bg-white active:scale-95"
                onClick={() => void player.toggle()}
                aria-label={playing ? "Pause" : "Play"}
              >
                {playing ? <IconPause size={15} /> : <IconPlay size={15} />}
              </button>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => void player.next()} aria-label="Next">
                <IconNext size={15} />
              </button>
              <button
                className={`btn btn-ghost btn-icon btn-sm ${player.repeat !== "off" ? "text-accent" : ""}`}
                onClick={() => player.setRepeat(player.repeat === "off" ? "all" : player.repeat === "all" ? "one" : "off")}
                aria-label="Repeat"
              >
                <IconRepeat size={14} one={player.repeat === "one"} />
              </button>
              <span className="ml-2 hidden text-[10.5px] text-faint num lg:block">
                {formatDuration(position)} / {formatDuration(duration || current.durationSec)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              className={`btn btn-ghost btn-icon btn-sm ${player.isLiked(current.id) ? "text-accent" : ""}`}
              onClick={() => void player.toggleLike(current)}
              aria-label={player.isLiked(current.id) ? "Remove from liked songs" : "Save to liked songs"}
            >
              <IconHeart size={15} filled={player.isLiked(current.id)} />
            </button>
            <button className="btn btn-ghost btn-icon btn-sm max-md:!hidden" onClick={() => player.setQueueOpen(!player.queueOpen)} aria-label="Queue">
              <IconQueue size={15} />
            </button>
            <div className="hidden items-center gap-1.5 xl:flex">
              <button className="btn btn-ghost btn-icon btn-sm" onClick={player.toggleMute} aria-label="Mute">
                <IconVolume size={15} muted={settings.muted || settings.volume === 0} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={settings.muted ? 0 : settings.volume}
                onChange={(e) => player.setVolume(Number(e.target.value))}
                className="w-24"
                aria-label="Volume"
              />
            </div>
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => player.setExpanded(true)} aria-label="Expand player">
              <IconExpand size={15} />
            </button>
          </div>
        </div>
        {player.error ? (
          <div className="border-t border-white/8 px-4 py-1 text-[10.5px] text-accent-soft">{player.error}</div>
        ) : null}
      </div>
    </div>
  );
}
