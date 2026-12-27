"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useToast } from "@/components/providers";
import { useFetch } from "@/lib/client/hooks";
import { apiSafe } from "@/lib/client/api";
import type { Track } from "@/lib/types";
import { Cover, EmptyState, Skeleton, Tag, formatDuration, useDebounced } from "@/components/ui/primitives";
import { IconCheck, IconPlay, IconPlus, IconTrash, IconWave } from "@/components/ui/icons";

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

/* --------------------------- Automix playback ---------------------------- */

interface Deck {
  audio: HTMLAudioElement;
  gain: GainNode;
  filter: BiquadFilterNode;
}

function waitFor(check: () => boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const tick = () => {
      if (check()) resolve(true);
      else window.setTimeout(tick, 90);
    };
    tick();
  });
}

function scheduleFade(param: AudioParam, kind: Transition["inCurve"], from: number, to: number, duration: number, now: number) {
  const steps = 48;
  const values = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const progress = i / (steps - 1);
    values[i] = Math.max(0.0001, from + (to - from) * curveValue(kind, progress));
  }
  param.cancelScheduledValues(now);
  try {
    param.setValueCurveAtTime(values, now, Math.max(0.05, duration));
  } catch {
    param.setValueAtTime(to, now + duration);
  }
}

function useAutomix(items: MixItem[], tracks: Record<number, Track>) {
  const [playing, setPlaying] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const ctxRef = useRef<AudioContext | null>(null);
  const decksRef = useRef<(Deck | null)[]>([]);
  const cancelRef = useRef(false);
  const itemsRef = useRef(items);
  const tracksRef = useRef(tracks);
  itemsRef.current = items;
  tracksRef.current = tracks;

  const stop = useCallback(() => {
    cancelRef.current = true;
    for (const deck of decksRef.current) {
      if (!deck) continue;
      try {
        deck.audio.pause();
        deck.audio.src = "";
      } catch {
        /* ignore */
      }
    }
    decksRef.current = [];
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx) void ctx.close().catch(() => undefined);
    setPlaying(false);
    setPreparing(false);
    setCurrentIndex(-1);
  }, []);

  useEffect(() => stop, [stop]);

  const play = useCallback(async () => {
    const list = itemsRef.current.slice(0, 25);
    if (!list.length) return;
    stop();
    cancelRef.current = false;
    setPreparing(true);

    const ctx = new AudioContext();
    ctxRef.current = ctx;
    await ctx.resume().catch(() => undefined);

    const decks: (Deck | null)[] = [];
    for (const item of list) {
      if (cancelRef.current) return;
      const info = await apiSafe<{ sources: { url: string }[] }>(`/api/tracks/${item.songId}/play`);
      const url = info?.sources?.[0]?.url;
      if (!url) {
        decks.push(null);
        continue;
      }
      const audio = new Audio(url);
      audio.crossOrigin = "anonymous";
      audio.preload = "auto";
      const source = ctx.createMediaElementSource(audio);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 22000;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      decks.push({ audio, gain, filter });
    }
    if (cancelRef.current) return;
    decksRef.current = decks;
    setPreparing(false);
    setPlaying(true);

    const started = new Set<number>();
    for (let i = 0; i < list.length; i++) {
      if (cancelRef.current) break;
      const deck = decks[i];
      if (!deck) continue;
      const transition: Transition = { ...DEFAULT_TRANSITION, ...(list[i].transition ?? {}) };
      const nextDeck = i + 1 < list.length ? decks[i + 1] : null;
      setCurrentIndex(i);

      if (!started.has(i)) {
        const now = ctx.currentTime;
        deck.gain.gain.cancelScheduledValues(now);
        deck.gain.gain.setValueAtTime(1, now);
        deck.filter.frequency.cancelScheduledValues(now);
        deck.filter.frequency.setValueAtTime(22000, now);
        deck.audio.playbackRate = Math.max(0.85, Math.min(1.15, transition.speedFrom || 1));
        try {
          await deck.audio.play();
        } catch {
          continue;
        }
        started.add(i);
      }

      await waitFor(() => cancelRef.current || deck.audio.readyState >= 1 || deck.audio.ended);
      const duration = Number.isFinite(deck.audio.duration) && deck.audio.duration > 0 ? deck.audio.duration : (tracksRef.current[list[i].songId]?.durationSec ?? 150);
      const fade = nextDeck ? Math.min(transition.durationSec, Math.max(0.2, duration - 0.5)) : 0;
      const transitionAt = nextDeck ? Math.max(0.3, duration - fade) : duration;
      const reached = await waitFor(() => cancelRef.current || deck.audio.ended || deck.audio.currentTime >= transitionAt);
      if (!reached || cancelRef.current || !nextDeck) break;

      if (!started.has(i + 1)) {
        const now = ctx.currentTime;
        nextDeck.gain.gain.cancelScheduledValues(now);
        nextDeck.gain.gain.setValueAtTime(0.0001, now);
        nextDeck.audio.playbackRate = Math.max(0.85, Math.min(1.15, transition.speedTo || 1));
        try {
          await nextDeck.audio.play();
        } catch {
          /* skip broken deck on the next loop */
        }
        scheduleFade(deck.gain.gain, transition.outCurve, 1, 0, fade, now);
        scheduleFade(nextDeck.gain.gain, transition.inCurve, 0, 1, fade, now);
        if (transition.bassSwap) {
          deck.filter.frequency.cancelScheduledValues(now);
          deck.filter.frequency.setValueAtTime(22000, now);
          try {
            deck.filter.frequency.exponentialRampToValueAtTime(280, now + Math.max(0.1, fade * 0.55));
          } catch {
            /* ignore */
          }
        }
        started.add(i + 1);
      }
    }
    if (!cancelRef.current) stop();
  }, [stop]);

  return { playing, preparing, currentIndex, play, stop };
}

/* ------------------------------- editor --------------------------------- */

export default function MixEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const { data, loading } = useFetch<MixResponse>(`/api/mixes/${id}`, [id]);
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

  const automix = useAutomix(items, tracks);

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
    if (items.some((item) => item.songId === track.id)) {
      toast("That track is already in the mix.", "info");
      return;
    }
    apply([...items, { songId: track.id, transition: { ...DEFAULT_TRANSITION } }]);
    setTracks((prev) => ({ ...prev, [track.id]: track }));
    setQuery("");
    setResults([]);
    toast(`Added ${track.title}.`, "success");
  };

  const transitionFor = (index: number): Transition => ({ ...DEFAULT_TRANSITION, ...(items[index]?.transition ?? {}) });
  const activeItem = items[activeIndex];
  const outTrack = activeItem ? tracks[activeItem.songId] : null;
  const inTrack = items[activeIndex + 1] ? tracks[items[activeIndex + 1].songId] : null;
  const transition = transitionFor(activeIndex);
  const totalDuration = useMemo(
    () =>
      items.reduce((sum, item, index) => {
        const length = tracks[item.songId]?.durationSec ?? 180;
        if (index === items.length - 1) return sum + length;
        return sum + Math.max(1, length - transitionFor(index).durationSec);
      }, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, tracks],
  );

  const setTransition = (patch: Partial<Transition>) => {
    const next = [...items];
    const item = next[activeIndex];
    if (!item) return;
    item.transition = { ...DEFAULT_TRANSITION, ...(item.transition ?? {}), ...patch };
    apply(next);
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
        <Skeleton className="h-48 w-full rounded-[10px]" />
        <Skeleton className="mt-5 h-64 w-full rounded-[10px]" />
      </div>
    );
  }

  const coverTracks = items.map((item) => tracks[item.songId]).filter(Boolean).slice(0, 4);

  return (
    <div className="pb-6">
      {/* Spotify-style mix hero */}
      <section className="relative overflow-hidden border-b border-white/8" style={{ ["--ambient" as string]: "232 69 44" }}>
        <div className="ambient" />
        <div className="relative z-10 flex flex-col gap-6 px-4 pb-8 pt-8 md:flex-row md:items-end md:px-8 md:pb-10 md:pt-10">
          <div className="relative h-[168px] w-[168px] shrink-0 overflow-hidden rounded-[10px] border border-white/10 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)] md:h-[208px] md:w-[208px]">
            {coverTracks.length ? (
              <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[2px] bg-coal">
                {Array.from({ length: 4 }).map((_, i) => {
                  const track = coverTracks[i % coverTracks.length];
                  return <Cover key={i} era={track.eraName} cover={track.cover} accent={track.accent} className="!h-full !w-full !rounded-none" size="lg" />;
                })}
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent/30 to-coal text-accent">
                <IconWave size={48} />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow flex items-center gap-1.5">
              <IconWave size={11} /> Mix Studio · Automix
            </p>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="display mt-2 !w-full !max-w-[640px] !border-transparent !bg-transparent !p-0 !text-[38px] !leading-[0.95] text-bone focus:!border-transparent md:!text-[56px]"
              aria-label="Mix name"
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add a description"
              className="mt-2 !max-w-[560px] !border-transparent !bg-transparent !px-0 !text-[12px] text-muted"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span className="text-bone num">{items.length}</span> tracks
              <span className="text-faint">·</span>
              {Math.round(totalDuration / 60)} min
              <span className="text-faint">·</span>
              DJ-style beatmatched fades, bass swap and speed changes
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {automix.playing ? (
                <button className="btn h-11 px-6" onClick={automix.stop}>
                  Stop mix
                </button>
              ) : (
                <button className="btn btn-primary h-11 px-6 text-[13px]" onClick={() => void automix.play()} disabled={!items.length || automix.preparing}>
                  <IconPlay size={15} /> {automix.preparing ? "Preparing…" : "Play mix"}
                </button>
              )}
              <button className="btn h-11 px-4" onClick={undo} disabled={!historyRef.current.length} title={`${historyTick} changes`}>
                Undo
              </button>
              <button className="btn h-11 px-4" onClick={redo} disabled={!futureRef.current.length}>
                Redo
              </button>
              <button className="btn h-11 px-4" onClick={() => void save()} disabled={saving}>
                {saving ? "Saving…" : "Save mix"}
              </button>
            </div>
            {automix.playing || automix.preparing ? (
              <p className="mt-3 flex items-center gap-2 text-[11px] text-muted">
                <span className="flex h-4 items-end gap-[2px]">
                  {[0, 1, 2, 3].map((bar) => (
                    <span key={bar} className="eq-bar w-[2px] rounded-full bg-accent" style={{ animationDelay: `${bar * 120}ms` }} />
                  ))}
                </span>
                {automix.preparing
                  ? "Loading audio sources…"
                  : `Playing track ${automix.currentIndex + 1} of ${Math.min(items.length, 25)}${automix.currentIndex < items.length - 1 ? " · blending into the next track" : ""}`}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="grid gap-6 px-4 py-7 md:px-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <div className="overflow-hidden rounded-[10px] border border-white/8 bg-surface/30">
            {items.length ? (
              <ol className="px-2 py-1.5">
                {items.map((item, index) => {
                  const track = tracks[item.songId];
                  const active = activeIndex === index;
                  const playingThis = automix.playing && automix.currentIndex === index;
                  const fade = transitionFor(index);
                  return (
                    <li
                      key={`${item.songId}-${index}`}
                      className={`row-hover group flex items-center gap-3 rounded-[6px] px-2 py-2 ${active ? "bg-white/[0.07]" : ""}`}
                    >
                      <button className="flex w-6 shrink-0 justify-center" onClick={() => setActiveIndex(index)} aria-label={`Select track ${index + 1}`}>
                        {playingThis ? (
                          <span className="flex h-4 items-end gap-[2px]">
                            {[0, 1, 2].map((bar) => (
                              <span key={bar} className="eq-bar w-[2px] rounded-full bg-accent" style={{ animationDelay: `${bar * 120}ms` }} />
                            ))}
                          </span>
                        ) : (
                          <span className={`text-[11px] num ${active ? "text-accent" : "text-faint"}`}>{index + 1}</span>
                        )}
                      </button>
                      <Cover era={track?.eraName ?? "Era"} cover={track?.cover} accent={track?.accent} size="xs" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] text-bone">{track?.title ?? `Song ${item.songId}`}</span>
                        <span className="block truncate text-[10.5px] text-muted">
                          {track?.eraName ?? "Loading…"} {track ? `· ${formatDuration(track.durationSec)}` : ""}
                        </span>
                      </span>
                      {index < items.length - 1 ? (
                        <button
                          className={`chip !h-7 !text-[10.5px] ${active ? "!border-accent/50 !text-accent-soft" : ""}`}
                          onClick={() => setActiveIndex(index)}
                          title="Edit the transition into the next track"
                        >
                          <IconWave size={11} /> {fade.preset === "Custom" ? "Custom" : fade.preset} · {fade.durationSec.toFixed(1)}s
                        </button>
                      ) : (
                        <span className="text-[10px] text-faint">end</span>
                      )}
                      <button
                        className="text-faint opacity-0 transition-opacity hover:text-accent group-hover:opacity-100"
                        onClick={() => {
                          const next = items.filter((_, i) => i !== index);
                          apply(next);
                          setActiveIndex(Math.max(0, activeIndex > index ? activeIndex - 1 : activeIndex));
                        }}
                        aria-label="Remove from mix"
                      >
                        <IconTrash size={13} />
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="p-4">
                <EmptyState title="Empty mix" body="Search on the right and add at least two tracks. The mix plays with real crossfades between every pair." />
              </div>
            )}
          </div>

          <div className="rounded-[10px] border border-white/8 p-4 text-[11px] leading-relaxed text-muted">
            <p className="text-bone">How Automix plays</p>
            <p className="mt-1">
              Each track plays into the next with a real Web Audio crossfade: the outgoing gain follows the out curve, the incoming gain follows the in curve,
              bass swap sweeps a low-pass filter on the outgoing track at the midpoint, and speed changes use pitch-preserving playback rate. Track order in
              the list is the play order.
            </p>
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-[10px] border border-white/10 bg-surface/40 p-4">
            <div className="flex items-center justify-between">
              <p className="eyebrow">Transition {activeIndex + 1} → {activeIndex + 2}</p>
              <Tag tone={transition.preset === "Custom" ? "gold" : "accent"}>{transition.preset}</Tag>
            </div>

            {inTrack ? (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <p className="mb-1 truncate text-[10.5px] text-muted">Out · {outTrack?.title ?? "—"}</p>
                    <div className="h-[54px] overflow-hidden rounded-[5px] border border-white/8 bg-[#101014] p-1">
                      <CurveView kind={transition.outCurve} muted />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="mb-1 truncate text-[10.5px] text-muted">In · {inTrack.title}</p>
                    <div className="h-[54px] overflow-hidden rounded-[5px] border border-white/8 bg-[#101014] p-1">
                      <CurveView kind={transition.inCurve} />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(PRESETS).map((preset) => (
                    <button key={preset} className="chip !h-7 !text-[10.5px]" data-active={transition.preset === preset} onClick={() => setTransition(PRESETS[preset])}>
                      {preset}
                    </button>
                  ))}
                </div>

                <label className="field">
                  Transition length · {transition.durationSec.toFixed(1)} s
                  <input
                    type="range"
                    min={0.2}
                    max={16}
                    step={0.2}
                    value={transition.durationSec}
                    onChange={(e) => setTransition({ durationSec: Number(e.target.value), preset: "Custom" })}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="field">
                    Out curve
                    <select value={transition.outCurve} onChange={(e) => setTransition({ outCurve: e.target.value as Transition["outCurve"], preset: "Custom" })}>
                      <option value="linear">Linear</option>
                      <option value="equal-power">Equal power</option>
                      <option value="exponential">Exponential</option>
                    </select>
                  </label>
                  <label className="field">
                    In curve
                    <select value={transition.inCurve} onChange={(e) => setTransition({ inCurve: e.target.value as Transition["inCurve"], preset: "Custom" })}>
                      <option value="linear">Linear</option>
                      <option value="equal-power">Equal power</option>
                      <option value="exponential">Exponential</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="field">
                    Out speed · {transition.speedFrom.toFixed(2)}×
                    <input type="range" min={0.85} max={1.15} step={0.01} value={transition.speedFrom} onChange={(e) => setTransition({ speedFrom: Number(e.target.value), preset: "Custom" })} />
                  </label>
                  <label className="field">
                    In speed · {transition.speedTo.toFixed(2)}×
                    <input type="range" min={0.85} max={1.15} step={0.01} value={transition.speedTo} onChange={(e) => setTransition({ speedTo: Number(e.target.value), preset: "Custom" })} />
                  </label>
                </div>
                <button
                  role="switch"
                  aria-checked={transition.bassSwap}
                  onClick={() => setTransition({ bassSwap: !transition.bassSwap, preset: "Custom" })}
                  className="flex w-full items-center gap-2 rounded-[6px] border border-white/8 px-2.5 py-2 text-left text-[11.5px] text-muted transition-colors hover:border-white/15 hover:text-bone"
                >
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${transition.bassSwap ? "border-accent bg-accent text-white" : "border-white/25"}`}>
                    {transition.bassSwap ? <IconCheck size={10} /> : null}
                  </span>
                  Bass swap at midpoint
                </button>
              </div>
            ) : (
              <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
                {items.length ? "This is the last track. Add another one to edit the transition into it." : "Add tracks to start editing transitions."}
              </p>
            )}
          </div>

          <div className="rounded-[10px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Add a track</p>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs to add" />
            {results.length ? (
              <div className="pop mt-2 space-y-1">
                {results.map((track) => (
                  <button key={track.id} className="row-hover flex w-full items-center gap-2 rounded-[5px] px-1.5 py-1.5 text-left" onClick={() => void addTrack(track)}>
                    <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] text-bone">{track.title}</span>
                      <span className="block truncate text-[10px] text-muted">{track.eraName}</span>
                    </span>
                    <IconPlus size={13} className="text-faint" />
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
        </aside>
      </div>
    </div>
  );
}

function CurveView({ kind, muted = false }: { kind: Transition["inCurve"]; muted?: boolean }) {
  const points = Array.from({ length: 24 }, (_, i) => {
    const p = i / 23;
    const v = curveValue(kind, p);
    return `${(p * 100).toFixed(1)},${(100 - v * 100).toFixed(1)}`;
  });
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full" aria-hidden>
      <polyline points={points.join(" ")} fill="none" stroke={muted ? "#91919a" : "#e8452c"} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <line x1="0" y1="100" x2="100" y2="100" stroke="rgba(255,255,255,0.15)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
