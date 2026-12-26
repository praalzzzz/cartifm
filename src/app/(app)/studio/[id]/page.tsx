"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePlayer, useToast } from "@/components/providers";
import { useFetch } from "@/lib/client/hooks";
import { api, apiSafe } from "@/lib/client/api";
import type { Track } from "@/lib/types";
import { Cover, EmptyState, Skeleton, Tag, formatDuration, useDebounced } from "@/components/ui/primitives";
import { IconCheck, IconPlay, IconTrash } from "@/components/ui/icons";

interface Transition {
  durationSec: number;
  inCurve: "linear" | "equal-power" | "exponential";
  outCurve: "linear" | "equal-power" | "exponential";
  bassSwap: boolean;
  speedFrom: number;
  speedTo: number;
  preset: string;
}

interface MixItem {
  songId: number;
  transition?: Transition;
}

interface MixResponse {
  mix: { id: number; name: string; description: string; items: MixItem[]; isPublic: boolean; ownerId: number };
}

const DEFAULT_TRANSITION: Transition = {
  durationSec: 6,
  inCurve: "equal-power",
  outCurve: "linear",
  bassSwap: true,
  speedFrom: 1,
  speedTo: 1,
  preset: "Smooth",
};

const PRESETS: Record<string, Partial<Transition> & { durationSec: number }> = {
  Smooth: { durationSec: 6, inCurve: "equal-power", outCurve: "linear", bassSwap: true, preset: "Smooth" },
  "Classic crossfade": { durationSec: 4, inCurve: "linear", outCurve: "linear", bassSwap: false, preset: "Classic crossfade" },
  "Quick cut": { durationSec: 0.4, inCurve: "linear", outCurve: "linear", bassSwap: false, preset: "Quick cut" },
  "Long blend": { durationSec: 10, inCurve: "equal-power", outCurve: "equal-power", bassSwap: true, preset: "Long blend" },
  "Bass swap": { durationSec: 5, inCurve: "equal-power", outCurve: "linear", bassSwap: true, preset: "Bass swap" },
  "Energy build": { durationSec: 8, inCurve: "exponential", outCurve: "linear", bassSwap: false, preset: "Energy build" },
};

function curveValue(kind: Transition["inCurve"], progress: number) {
  if (kind === "linear") return progress;
  if (kind === "exponential") return Math.pow(progress, 2.4);
  return Math.sin((progress * Math.PI) / 2);
}

export default function MixEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const player = usePlayer();
  const { data, loading, reload } = useFetch<MixResponse>(`/api/mixes/${id}`, [id]);
  const [items, setItems] = useState<MixItem[]>([]);
  const [tracks, setTracks] = useState<Record<number, Track>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 250);
  const [results, setResults] = useState<Track[]>([]);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const historyRef = useRef<MixItem[][]>([]);
  const futureRef = useRef<MixItem[][]>([]);
  const [historyTick, setHistoryTick] = useState(0);
  const peaksRef = useRef<Map<number, number[]>>(new Map());
  const canvasA = useRef<HTMLCanvasElement>(null);
  const canvasB = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!data?.mix) return;
    setItems(data.mix.items ?? []);
    setName(data.mix.name);
    setDescription(data.mix.description);
  }, [data]);

  useEffect(() => {
    if (!debounced) {
      setResults([]);
      return;
    }
    void apiSafe<{ tracks: Track[] }>(`/api/tracks?q=${encodeURIComponent(debounced)}&limit=8`).then((res) => setResults(res?.tracks ?? []));
  }, [debounced]);

  const ensureTrack = useCallback(
    async (songId: number) => {
      if (tracks[songId]) return tracks[songId];
      const res = await apiSafe<{ track: Track }>(`/api/tracks/${songId}`);
      if (res?.track) {
        setTracks((prev) => ({ ...prev, [songId]: res.track }));
        return res.track;
      }
      return null;
    },
    [tracks],
  );

  useEffect(() => {
    items.forEach((item) => void ensureTrack(item.songId));
  }, [items, ensureTrack]);

  const apply = (next: MixItem[], record = true) => {
    if (record) {
      historyRef.current.push(JSON.parse(JSON.stringify(items)));
      futureRef.current = [];
      setHistoryTick((t) => t + 1);
    }
    setItems(next);
  };

  const addTrack = async (track: Track) => {
    const exists = items.some((item) => item.songId === track.id);
    if (exists) {
      toast("That track is already in the mix.", "info");
      return;
    }
    apply([...items, { songId: track.id, transition: { ...DEFAULT_TRANSITION } }]);
    setTracks((prev) => ({ ...prev, [track.id]: track }));
    setQuery("");
    setResults([]);
  };

  const setTransition = (patch: Partial<Transition>) => {
    const next = [...items];
    const item = next[activeIndex];
    if (!item) return;
    item.transition = { ...DEFAULT_TRANSITION, ...(item.transition ?? {}), ...patch };
    apply(next);
  };

  const outTrack = items[activeIndex] ? tracks[items[activeIndex].songId] : null;
  const inTrack = items[activeIndex + 1] ? tracks[items[activeIndex + 1].songId] : null;
  const transition = { ...DEFAULT_TRANSITION, ...(items[activeIndex]?.transition ?? {}) };

  /* draw waveform peaks */
  useEffect(() => {
    const draw = async (track: Track | null | undefined, canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#101014";
      ctx.fillRect(0, 0, width, height);
      if (!track) {
        ctx.fillStyle = "#61616a";
        ctx.font = "12px Inter, sans-serif";
        ctx.fillText("Pick a track", 12, height / 2);
        return;
      }
      let peaks = peaksRef.current.get(track.id);
      if (!peaks) {
        try {
          const info = await apiSafe<{ sources: { url: string }[] }>(`/api/tracks/${track.id}/play`);
          const url = info?.sources[0]?.url;
          if (url) {
            const res = await fetch(url);
            const arrayBuffer = await res.arrayBuffer();
            const context = new AudioContext();
            const audio = await context.decodeAudioData(arrayBuffer);
            const channel = audio.getChannelData(0);
            const buckets = 320;
            const step = Math.floor(channel.length / buckets);
            const values: number[] = [];
            for (let i = 0; i < buckets; i++) {
              let max = 0;
              for (let j = 0; j < step; j += 32) {
                const v = Math.abs(channel[i * step + j] ?? 0);
                if (v > max) max = v;
              }
              values.push(max);
            }
            peaks = values;
            peaksRef.current.set(track.id, values);
            await context.close();
          }
        } catch {
          peaks = undefined;
        }
      }
      if (!peaks) {
        // Fall back to a synthesised envelope when decoding is blocked.
        peaks = Array.from({ length: 320 }, (_, i) => Math.abs(Math.sin(i / 7) * Math.cos(i / 23)) * 0.7 + 0.1);
      }
      ctx.fillStyle = "#7f9a86";
      const mid = height / 2;
      peaks.forEach((value, i) => {
        const h = Math.max(1, value * height * 0.9);
        ctx.fillRect((i / peaks!.length) * width, mid - h / 2, width / peaks!.length - 1, h);
      });
      ctx.fillStyle = "rgba(236,235,230,0.7)";
      ctx.font = "10px Inter, sans-serif";
      ctx.fillText(track.title.slice(0, 42), 10, 14);
    };
    void draw(outTrack, canvasA.current);
    void draw(inTrack, canvasB.current);
  }, [outTrack, inTrack]);

  const preview = async () => {
    if (!outTrack || !inTrack) return;
    previewRef.current?.stop();
    const outInfo = await apiSafe<{ sources: { url: string }[] }>(`/api/tracks/${outTrack.id}/play`);
    const inInfo = await apiSafe<{ sources: { url: string }[] }>(`/api/tracks/${inTrack.id}/play`);
    const outUrl = outInfo?.sources[0]?.url;
    const inUrl = inInfo?.sources[0]?.url;
    if (!outUrl || !inUrl) {
      toast("Both tracks need a playable source to preview.", "error");
      return;
    }
    player.pause();
    const a = new Audio(outUrl);
    a.crossOrigin = "anonymous";
    const b = new Audio(inUrl);
    b.crossOrigin = "anonymous";
    a.volume = 0.85;
    b.volume = 0;
    try {
      a.currentTime = Math.max(0, (outTrack.durationSec ?? 120) - transition.durationSec - 1);
      await Promise.all([a.play(), b.play()]);
    } catch {
      toast("The browser blocked preview playback. Press play again.", "error");
      return;
    }
    const started = performance.now();
    const total = transition.durationSec * 1000;
    let frame = 0;
    const tick = () => {
      const progress = Math.min(1, (performance.now() - started) / total);
      a.volume = Math.max(0, 0.85 * (1 - curveValue(transition.outCurve, progress)));
      b.volume = Math.min(1, 0.85 * curveValue(transition.inCurve, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        a.pause();
        b.volume = 0.85;
        previewRef.current = {
          stop: () => {
            b.pause();
            cancelAnimationFrame(frame);
          },
        };
      }
    };
    frame = requestAnimationFrame(tick);
    previewRef.current = {
      stop: () => {
        cancelAnimationFrame(frame);
        a.pause();
        b.pause();
      },
    };
  };

  const save = async () => {
    setSaving(true);
    const res = await apiSafe(`/api/mixes/${id}`, { method: "PATCH", json: { name, description, items } });
    setSaving(false);
    if (res) toast("Mix saved.", "success");
    else toast("Could not save the mix.", "error");
  };

  const undo = () => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    futureRef.current.push(JSON.parse(JSON.stringify(items)));
    setItems(prev);
    setHistoryTick((t) => t + 1);
  };

  const redo = () => {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(JSON.parse(JSON.stringify(items)));
    setItems(next);
    setHistoryTick((t) => t + 1);
  };

  if (loading || !data) {
    return (
      <div className="px-4 py-8 md:px-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-4 h-40 w-full" />
        <Skeleton className="mt-3 h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Mix Studio</p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="display mt-2 !w-full !max-w-[560px] !border-transparent !bg-transparent !p-0 !text-[34px] !leading-none text-bone focus:!border-transparent"
            aria-label="Mix name"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className="mt-2 !max-w-[560px] !border-transparent !bg-transparent !px-0 !text-[11.5px] text-muted"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={undo} disabled={!historyRef.current.length} title={`${historyTick} changes`}>
            Undo
          </button>
          <button className="btn btn-sm" onClick={redo} disabled={!futureRef.current.length}>
            Redo
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save mix"}
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <div className="rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <div className="flex items-center justify-between">
              <p className="eyebrow">Transition {activeIndex + 1} → {activeIndex + 2}</p>
              <Tag tone="accent">{transition.preset}</Tag>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <p className="mb-1 text-[10.5px] text-muted">Outgoing {outTrack ? `· ${outTrack.title}` : ""}</p>
                <canvas ref={canvasA} width={420} height={90} className="w-full rounded-[3px] border border-white/8" />
              </div>
              <div>
                <p className="mb-1 text-[10.5px] text-muted">Incoming {inTrack ? `· ${inTrack.title}` : ""}</p>
                <canvas ref={canvasB} width={420} height={90} className="w-full rounded-[3px] border border-white/8" />
              </div>
            </div>

            {inTrack ? (
              <>
                <div className="relative mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-[3px] border border-white/8 p-2.5">
                    <p className="mb-2 text-[10px] uppercase tracking-[0.12em] text-faint">Out curve</p>
                    <CurveView kind={transition.outCurve} />
                  </div>
                  <div className="rounded-[3px] border border-white/8 p-2.5">
                    <p className="mb-2 text-[10px] uppercase tracking-[0.12em] text-faint">In curve</p>
                    <CurveView kind={transition.inCurve} />
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="field">
                    Transition length: {transition.durationSec.toFixed(1)} s
                    <input
                      type="range"
                      min={0.2}
                      max={16}
                      step={0.2}
                      value={transition.durationSec}
                      onChange={(e) => setTransition({ durationSec: Number(e.target.value), preset: "Custom" })}
                    />
                  </label>
                  <label className="field">
                    Outgoing curve
                    <select value={transition.outCurve} onChange={(e) => setTransition({ outCurve: e.target.value as Transition["outCurve"], preset: "Custom" })}>
                      <option value="linear">Linear</option>
                      <option value="equal-power">Equal power</option>
                      <option value="exponential">Exponential</option>
                    </select>
                  </label>
                  <label className="field">
                    Incoming curve
                    <select value={transition.inCurve} onChange={(e) => setTransition({ inCurve: e.target.value as Transition["inCurve"], preset: "Custom" })}>
                      <option value="linear">Linear</option>
                      <option value="equal-power">Equal power</option>
                      <option value="exponential">Exponential</option>
                    </select>
                  </label>
                  <label className="field">
                    Outgoing speed {transition.speedFrom.toFixed(2)}×
                    <input type="range" min={0.85} max={1.15} step={0.01} value={transition.speedFrom} onChange={(e) => setTransition({ speedFrom: Number(e.target.value) })} />
                  </label>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-[11.5px] text-muted">
                    <input type="checkbox" checked={transition.bassSwap} onChange={(e) => setTransition({ bassSwap: e.target.checked })} /> Bass swap at midpoint
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.keys(PRESETS).map((preset) => (
                      <button key={preset} className="chip" data-active={transition.preset === preset} onClick={() => setTransition(PRESETS[preset])}>
                        {preset}
                      </button>
                    ))}
                  </div>
                  <button className="btn btn-sm ml-auto" onClick={() => void preview()}>
                    <IconPlay size={11} /> Preview transition
                  </button>
                  <button className="btn btn-sm" onClick={() => previewRef.current?.stop()}>
                    Stop
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-4 text-[11.5px] text-muted">Add a second track to edit the transition into it.</p>
            )}
          </div>

          <div className="mt-4 rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Mix timeline</p>
            {items.length ? (
              <ol className="space-y-1">
                {items.map((item, index) => {
                  const track = tracks[item.songId];
                  return (
                    <li
                      key={`${item.songId}-${index}`}
                      className={`row-hover flex items-center gap-2 rounded px-1.5 py-1.5 ${activeIndex === index ? "bg-white/8" : ""}`}
                    >
                      <button className="w-5 text-[10px] text-faint num" onClick={() => setActiveIndex(index)}>
                        {index + 1}
                      </button>
                      <Cover era={track?.eraName ?? "Era"} cover={track?.cover} accent={track?.accent} size="xs" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] text-bone">{track?.title ?? `Song ${item.songId}`}</span>
                        <span className="block truncate text-[10px] text-muted">
                          {track?.eraName ?? ""} {track ? `· ${formatDuration(track.durationSec)}` : ""}
                        </span>
                      </span>
                      {index < items.length - 1 ? (
                        <button className="text-[10px] text-faint hover:text-bone" onClick={() => setActiveIndex(index)}>
                          transition {Math.round(item.transition?.durationSec ?? 6)}s
                        </button>
                      ) : null}
                      <button
                        className="text-faint hover:text-accent"
                        onClick={() => {
                          const next = items.filter((_, i) => i !== index);
                          apply(next);
                          setActiveIndex(Math.max(0, activeIndex > index ? activeIndex - 1 : activeIndex));
                        }}
                        aria-label="Remove from mix"
                      >
                        <IconTrash size={12} />
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyState title="Empty mix" body="Search below and add at least two tracks." />
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Add a track</p>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs" />
            {results.length ? (
              <div className="mt-2 space-y-1">
                {results.map((track) => (
                  <button
                    key={track.id}
                    className="row-hover flex w-full items-center gap-2 rounded px-1 py-1.5 text-left"
                    onClick={() => void addTrack(track)}
                  >
                    <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] text-bone">{track.title}</span>
                      <span className="block truncate text-[10px] text-muted">{track.eraName}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            {items.length > 1 ? (
              <button
                className="btn btn-sm mt-3 w-full"
                onClick={() => {
                  const reordered = [...items];
                  reordered.push(reordered.shift()!);
                  apply(reordered);
                }}
              >
                Rotate order
              </button>
            ) : null}
          </div>

          <div className="rounded-[6px] border border-white/8 p-4 text-[10.5px] leading-relaxed text-faint">
            <p className="text-bone">Waveforms</p>
            <p className="mt-1">
              Peaks are decoded in your browser from the same source the player uses. If decoding is blocked, the view shows a placeholder envelope and
              the transition still saves and previews.
            </p>
            <p className="mt-2">
              Saved mixes appear under Playlists in your library. <IconCheck size={10} className="inline" /> Beat markers need beat analysis, which uses
              the waveform start and the track tempo field when present.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CurveView({ kind }: { kind: Transition["inCurve"] }) {
  const points = Array.from({ length: 24 }, (_, i) => {
    const p = i / 23;
    const v = curveValue(kind, p);
    return `${(p * 100).toFixed(1)},${(100 - v * 100).toFixed(1)}`;
  });
  return (
    <svg viewBox="0 0 100 100" className="h-16 w-full" aria-hidden>
      <polyline points={points.join(" ")} fill="none" stroke="#e8452c" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <line x1="0" y1="100" x2="100" y2="100" stroke="rgba(255,255,255,0.15)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
