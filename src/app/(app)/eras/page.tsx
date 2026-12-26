"use client";

import { useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import type { EraSummary } from "@/lib/types";
import { EraCard } from "@/components/cards";
import { Skeleton } from "@/components/ui/primitives";
import { ChipRow } from "@/components/cards";

const SORTS = [
  { key: "period", label: "Chronology" },
  { key: "tracks", label: "Most recordings" },
  { key: "playable", label: "Most playable" },
  { key: "name", label: "A–Z" },
];

export default function ErasPage() {
  const { data, loading } = useFetch<{ eras: EraSummary[] }>("/api/eras");
  const [sort, setSort] = useState("period");

  const eras = [...(data?.eras ?? [])].sort((a, b) => {
    if (sort === "tracks") return b.trackCount - a.trackCount;
    if (sort === "playable") return b.playableCount - a.playableCount;
    if (sort === "name") return a.name.localeCompare(b.name);
    return Number(a.periodStart ?? 9999) - Number(b.periodStart ?? 9999) || a.name.localeCompare(b.name);
  });

  const totalTracks = eras.reduce((sum, era) => sum + era.trackCount, 0);
  const totalPlayable = eras.reduce((sum, era) => sum + era.playableCount, 0);

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow">Catalogue</p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone md:text-[54px]">Eras</h1>
      <p className="mt-2 max-w-[62ch] text-[12.5px] leading-relaxed text-muted">
        {eras.length} eras and projects, {totalTracks.toLocaleString()} recordings, {totalPlayable.toLocaleString()} with a streamable source. Every
        album, mixtape and unreleased era the trackers document.
      </p>

      <div className="mt-6 flex items-center justify-between gap-4">
        <ChipRow options={SORTS} value={sort} onChange={setSort} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {loading
          ? Array.from({ length: 10 }).map((_, i) => (
              <div key={i}>
                <Skeleton className="aspect-square w-full" />
                <Skeleton className="mt-2 h-3 w-3/4" />
              </div>
            ))
          : eras.map((era) => <EraCard key={era.id} era={era} size="lg" />)}
      </div>
    </div>
  );
}
