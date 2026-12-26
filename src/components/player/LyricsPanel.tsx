"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayer } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import { EmptyState, Spinner } from "@/components/ui/primitives";

interface LyricLine {
  t: number | null;
  text: string;
}

interface LyricsResponse {
  lyrics: { lines: LyricLine[]; synced: boolean; source: string } | null;
}

export function LyricsPanel({ trackId, onSeek }: { trackId: number; onSeek: (t: number) => void }) {
  const { position } = usePlayer();
  const [data, setData] = useState<LyricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [full, setFull] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    void apiSafe<LyricsResponse>(`/api/lyrics/${trackId}`).then((res) => {
      setData(res ?? { lyrics: null });
      setLoading(false);
    });
  }, [trackId]);

  const lines = data?.lyrics?.lines ?? [];
  const activeIndex = data?.lyrics?.synced
    ? lines.reduce((acc, line, i) => (line.t != null && line.t <= position + 0.15 ? i : acc), -1)
    : -1;

  useEffect(() => {
    if (!full || activeIndex < 0) return;
    const el = containerRef.current?.querySelector<HTMLElement>(`[data-line="${activeIndex}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIndex, full]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <Spinner size={13} /> Loading lyrics…
      </div>
    );
  }

  if (!data?.lyrics || lines.length === 0) {
    return (
      <EmptyState
        title="No lyrics for this recording"
        body="Lyrics are added only from licensed or authorized sources. Admins can add or correct lyrics in the admin dashboard."
      />
    );
  }

  const body = (
    <div ref={containerRef} className={`space-y-2.5 ${full ? "text-[19px] leading-[1.5]" : "text-[14px] leading-relaxed"}`}>
      {lines.map((line, i) => (
        <p
          key={i}
          data-line={i}
          onClick={() => line.t != null && onSeek(line.t)}
          className={`cursor-pointer transition-colors ${
            i === activeIndex ? "text-bone" : "text-muted/70 hover:text-muted"
          }`}
        >
          {line.text || "…"}
        </p>
      ))}
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <span className="eyebrow">{data.lyrics.synced ? "Synced lyrics" : "Plain lyrics"}</span>
        <button className="text-[11px] text-muted hover:text-bone" onClick={() => setFull(true)}>
          Full screen
        </button>
      </div>
      {body}
      {data.lyrics.source ? <p className="mt-4 text-[10px] text-faint">Source: {data.lyrics.source}</p> : null}

      {full ? (
        <div className="fixed inset-0 z-[95] flex flex-col bg-ink/97 backdrop-blur-xl">
          <div className="flex h-14 items-center justify-between px-5">
            <span className="eyebrow">Lyrics</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setFull(false)}>
              Close
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 pb-16">
            <div className="mx-auto max-w-[720px]">{body}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
