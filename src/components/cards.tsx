"use client";

import Link from "next/link";
import { usePlayer } from "@/components/providers";
import { Cover } from "@/components/ui/primitives";
import { IconPlay } from "@/components/ui/icons";
import type { EraSummary, Track } from "@/lib/types";

export function EraCard({ era, size = "md" }: { era: EraSummary; size?: "sm" | "md" | "lg" }) {
  return (
    <Link href={`/eras/${era.slug}`} className={`group block ${size === "lg" ? "w-full" : "w-[150px] shrink-0 snap-start md:w-[172px]"}`}>
      <div className="relative overflow-hidden rounded-[8px] transition-transform duration-300 group-hover:-translate-y-0.5">
        <Cover era={era.name} cover={era.cover} accent={era.accent} className="!h-auto aspect-square w-full" size="lg" />
        <div className="absolute inset-0 z-[3] bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
        <span className="play-fab absolute bottom-3 right-3 z-[4] h-9 w-9 translate-y-2 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
          <IconPlay size={14} />
        </span>
      </div>
      <p className="mt-2 truncate text-[12.5px] font-medium text-bone">{era.name}</p>
      <p className="truncate text-[10.5px] text-muted">
        {era.periodStart ? `${era.periodStart}${era.periodEnd && era.periodEnd !== era.periodStart ? `–${era.periodEnd}` : ""} · ` : ""}
        {era.trackCount} recordings
      </p>
    </Link>
  );
}

export function MixCard({
  title,
  subtitle,
  tracks,
  accent,
  label,
}: {
  title: string;
  subtitle: string;
  tracks: Track[];
  accent: string;
  label?: string;
}) {
  const player = usePlayer();
  const coverEra = tracks[0]?.eraName ?? title;
  return (
    <div className="tile tile-lift group w-[240px] shrink-0 snap-start overflow-hidden md:w-[300px]">
      <button
        className="relative block w-full text-left"
        onClick={() => tracks.length && void player.playQueue(tracks, 0, title)}
        aria-label={`Play ${title}`}
      >
        <div className="relative aspect-[2/1] overflow-hidden" style={{ background: `linear-gradient(135deg, ${accent}33, #0d0d10)` }}>
          <div className="absolute inset-0 flex flex-wrap gap-1 p-2 opacity-60">
            {tracks.slice(0, 6).map((track, i) => (
              <div key={`${track.id}-${i}`} className="h-[calc(50%-2px)] w-[calc(33.33%-3px)]">
                <Cover era={track.eraName} cover={track.cover} accent={track.accent} className="!h-full !w-full !rounded-[2px]" size="xs" />
              </div>
            ))}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
          <span className="play-fab absolute bottom-3 right-3 h-9 w-9 translate-y-2 opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
            <IconPlay size={14} />
          </span>
          {label ? <span className="absolute left-3 top-3 tag tag-accent bg-black/60">{label}</span> : null}
        </div>
        <div className="p-3">
          <p className="display text-[19px] leading-tight text-bone">{title}</p>
          <p className="mt-0.5 truncate text-[10.5px] text-muted">{subtitle}</p>
        </div>
      </button>
    </div>
  );
}

export function CompactTrackCard({ track }: { track: Track }) {
  const player = usePlayer();
  return (
    <button
      className="group w-[152px] shrink-0 snap-start text-left md:w-[168px]"
      onClick={() => void player.playQueue([track], 0, track.eraName)}
    >
      <div className="relative overflow-hidden rounded-[8px]">
        <Cover era={track.eraName} cover={track.cover} accent={track.accent} className="!h-auto aspect-square w-full" size="lg" />
        <span className="play-fab absolute bottom-2.5 right-2.5 h-8 w-8 opacity-0 transition-opacity group-hover:opacity-100">
          <IconPlay size={12} />
        </span>
      </div>
      <p className="mt-2 truncate text-[12px] text-bone">{track.title}</p>
      <p className="truncate text-[10.5px] text-muted">{track.eraName}</p>
    </button>
  );
}

export function ChipRow({
  options,
  value,
  onChange,
}: {
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="hide-scrollbar flex gap-1.5 overflow-x-auto">
      {options.map((option) => (
        <button key={option.key} className="chip" data-active={value === option.key} onClick={() => onChange(option.key)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
