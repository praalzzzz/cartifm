"use client";

import { useMemo, useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import type { EraSummary, Track } from "@/lib/types";
import { Cover, Skeleton, Tag, formatDuration } from "@/components/ui/primitives";
import { IconCheck, IconNext, IconPause, IconPlay, IconShuffle, IconSpark } from "@/components/ui/icons";

interface DJSegment {
  id: string;
  title: string;
  commentary: string;
  tracks: Track[];
}

interface DJSession {
  key: string;
  title: string;
  intro: string;
  tracks: Track[];
  segments: DJSegment[];
  targetMinutes: number;
}

type Mood = "" | "aggressive" | "chill";

export default function DJPage() {
  const { me } = useAuth();
  const { toast } = useToast();
  const player = usePlayer();
  const [minutes, setMinutes] = useState(30);
  const [era, setEra] = useState("");
  const [mood, setMood] = useState<Mood>("");
  const [discover, setDiscover] = useState(false);
  const [request, setRequest] = useState("");
  const [nonce, setNonce] = useState(0);
  const [excluded, setExcluded] = useState<number[]>([]);

  const query = useMemo(() => {
    const params = new URLSearchParams({ minutes: String(minutes), guest: player.guestId });
    if (era) params.set("era", era);
    if (mood) params.set("mood", mood);
    if (discover) params.set("mode", "discover");
    params.set("nonce", String(nonce));
    return `/api/dj?${params.toString()}`;
  }, [minutes, era, mood, discover, nonce, player.guestId]);

  const { data, loading, reload } = useFetch<{ session: DJSession; hasSignal: boolean }>(query, [query]);
  const { data: erasData } = useFetch<{ eras: EraSummary[] }>("/api/eras");
  const session = data?.session;
  const segments = session?.segments?.length
    ? session.segments
    : session
      ? [{ id: "seg-1", title: "Session", commentary: session.intro, tracks: session.tracks }]
      : [];
  const contextLabel = session ? `AI DJ · ${session.title}` : "";
  const djActive = player.contextLabel === contextLabel;
  const currentSegmentIndex = djActive && player.current ? segments.findIndex((segment) => segment.tracks.some((track) => track.id === player.current?.id)) : -1;
  const currentSegment = currentSegmentIndex >= 0 ? segments[currentSegmentIndex] : null;
  const firstAccent = session?.tracks[0]?.accent ?? "#e8452c";

  const sendFeedback = async (action: string, track?: Track, extra?: Record<string, unknown>) => {
    await apiSafe("/api/dj", { method: "POST", json: { action, songId: track?.id, guest: player.guestId, ...extra } });
    if (track && (action === "avoid" || action === "less")) setExcluded((prev) => [...prev, track.id]);
    toast(
      action === "more"
        ? "Got it. More like this."
        : action === "less"
          ? "Got it. Less like this."
          : action === "avoid"
            ? "I will skip that song next time."
            : action === "era"
              ? "Got it. More from this era."
              : "Request applied.",
      "success",
    );
    reload();
  };

  /**
   * Natural-language requests. Deterministic and rule based: it maps words to
   * the same controls above. It is not a language model and never invents songs.
   */
  const parseRequest = () => {
    const text = request.toLowerCase();
    const foundEra = (erasData?.eras ?? []).find((item) => text.includes(item.name.toLowerCase()) || text.includes(item.slug.replace(/-/g, " ")));
    const minuteMatch = text.match(/(\d{1,3})\s*(minute|min)/);
    const wantsNew = /(new|haven.?t heard|unheard|discover)/.test(text);
    const wantsAggressive = /(aggressive|hard|rage|hype)/.test(text);
    const wantsChill = /(chill|calm|slow|night|sleep)/.test(text);

    if (minuteMatch) setMinutes(Math.min(120, Number(minuteMatch[1])));
    if (foundEra) setEra(foundEra.slug);
    setDiscover(wantsNew);
    setMood(wantsAggressive ? "aggressive" : wantsChill ? "chill" : "");
    setNonce((n) => n + 1);
    toast("New session built from your request.", "success");
  };

  const playSegment = (segmentIndex: number, trackIndex = 0) => {
    if (!session) return;
    const target = segments[segmentIndex]?.tracks[trackIndex];
    if (!target) return;
    const flatIndex = session.tracks.findIndex((track) => track.id === target.id);
    void player.playQueue(session.tracks, Math.max(0, flatIndex), contextLabel);
  };

  const skipSegment = () => {
    if (!session) return;
    const nextIndex = currentSegmentIndex + 1;
    if (nextIndex >= 0 && nextIndex < segments.length) playSegment(nextIndex);
    else toast("That was the last block of this session.", "info");
  };

  return (
    <div className="pb-6">
      {/* Spotify-DJ style hero */}
      <section className="relative overflow-hidden border-b border-white/8" style={{ ["--ambient" as string]: hexToRgb(firstAccent) }}>
        <div className="ambient" />
        <div className="relative z-10 flex flex-col gap-7 px-4 pb-8 pt-8 md:flex-row md:items-end md:px-8 md:pb-10 md:pt-12">
          <div className="relative shrink-0">
            <div className="dj-orb flex h-[168px] w-[168px] items-center justify-center rounded-full md:h-[210px] md:w-[210px]">
              <div className="dj-orb-ring" />
              <span className="display relative z-10 text-[56px] leading-none text-white md:text-[70px]">DJ</span>
            </div>
            {djActive && player.playing ? (
              <span className="absolute bottom-3 right-3 flex h-9 items-center gap-[3px] rounded-full border border-white/15 bg-black/60 px-3 backdrop-blur">
                {[0, 1, 2, 3].map((bar) => (
                  <span key={bar} className="eq-bar" style={{ animationDelay: `${bar * 140}ms` }} />
                ))}
              </span>
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow flex items-center gap-1.5">
              <IconSpark size={11} /> AI DJ · made for you
            </p>
            <h1 className="display mt-2 text-[44px] leading-[0.94] text-bone md:text-[68px]">Your Carti DJ</h1>
            <p className="mt-3 max-w-[64ch] text-[12.5px] leading-relaxed text-muted">
              {session?.intro ??
                "A continuous mix of blocks picked from your plays, completions, skips, likes and favorite eras. The DJ talks between blocks and follows your feedback."}
            </p>
            {session ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button className="btn btn-primary h-11 px-6 text-[13px]" onClick={() => playSegment(0)} disabled={!session.tracks.length}>
                  <IconPlay size={15} /> Play session
                </button>
                {djActive ? (
                  <button className="btn h-11 px-5" onClick={() => void player.toggle()}>
                    {player.playing ? <IconPause size={14} /> : <IconPlay size={14} />} {player.playing ? "Pause" : "Resume"}
                  </button>
                ) : null}
                <button className="btn h-11 px-5" onClick={() => [setDiscover(true), setNonce((n) => n + 1)]}>
                  <IconShuffle size={14} /> Surprise me
                </button>
                <button className="btn h-11 px-5" onClick={() => setNonce((n) => n + 1)}>
                  Rebuild
                </button>
                {djActive ? (
                  <button className="btn h-11 px-5" onClick={skipSegment}>
                    <IconNext size={14} /> Next block
                  </button>
                ) : null}
              </div>
            ) : null}
            {session ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                <Tag tone="accent">{session.title}</Tag>
                <Tag tone="gold">{session.tracks.length} songs</Tag>
                <Tag>{Math.round(session.tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0) / 60)} min</Tag>
                {data?.hasSignal ? <Tag tone="moss">Personalised</Tag> : <Tag>Vault rotation</Tag>}
                {discover ? <Tag tone="moss">Discovery</Tag> : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="grid gap-7 px-4 py-7 md:px-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {/* Now playing + DJ commentary */}
          {djActive && player.current ? (
            <div className="fade mb-5 overflow-hidden rounded-[10px] border border-white/10 bg-surface/50">
              <div className="flex items-center gap-3 border-b border-white/8 px-4 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[11px] font-bold text-accent">DJ</span>
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">Now playing</p>
                  <p className="truncate text-[12.5px] text-bone">
                    {player.current.title} <span className="text-muted">· {player.current.eraName}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button className="btn btn-ghost btn-sm" onClick={() => void sendFeedback("more", player.current ?? undefined)}>
                    More like this
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void sendFeedback("less", player.current ?? undefined)}>
                    Less like this
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void sendFeedback("avoid", player.current ?? undefined)}>
                    Skip in future
                  </button>
                </div>
              </div>
              {currentSegment ? (
                <div className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">DJ says</span>
                  <p className="text-[12.5px] leading-relaxed text-bone/90">“{currentSegment.commentary}”</p>
                </div>
              ) : null}
            </div>
          ) : null}

          {loading || !session ? (
            <div className="space-y-3">
              <Skeleton className="h-36 w-full rounded-[10px]" />
              <Skeleton className="h-24 w-full rounded-[10px]" />
              <Skeleton className="h-24 w-full rounded-[10px]" />
              <Skeleton className="h-24 w-full rounded-[10px]" />
            </div>
          ) : (
            <div className="space-y-4">
              {segments.map((segment, segmentIndex) => {
                const active = currentSegmentIndex === segmentIndex;
                return (
                  <section
                    key={segment.id}
                    className={`stagger overflow-hidden rounded-[10px] border transition-colors ${
                      active ? "border-accent/40 bg-accent/[0.045]" : "border-white/8 bg-surface/35 hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-start gap-3 px-4 pb-3 pt-4">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                          active ? "bg-accent text-white" : "bg-white/8 text-bone"
                        }`}
                      >
                        DJ
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13px] font-semibold text-bone">{segment.title}</p>
                          {active ? <Tag tone="accent">Playing</Tag> : null}
                          <span className="text-[10px] text-faint">{segment.tracks.length} songs</span>
                        </div>
                        <p className="mt-1 text-[12px] leading-relaxed text-muted">“{segment.commentary}”</p>
                      </div>
                      <button className="play-fab h-10 w-10 shrink-0" onClick={() => playSegment(segmentIndex)} aria-label={`Play ${segment.title}`}>
                        <IconPlay size={15} />
                      </button>
                    </div>
                    <ol className="border-t border-white/[0.06] px-2 py-1.5">
                      {segment.tracks.map((track, trackIndex) => {
                        const isCurrent = djActive && player.current?.id === track.id;
                        return (
                          <li key={track.id} className={`row-hover group flex items-center gap-2.5 rounded-[6px] px-2 py-2 ${isCurrent ? "bg-white/[0.07]" : ""}`}>
                            <span className="flex w-5 justify-center">
                              {isCurrent ? (
                                <span className="flex h-4 items-end gap-[2px]">
                                  {[0, 1, 2].map((bar) => (
                                    <span key={bar} className={`w-[2px] rounded-full bg-accent ${player.playing ? "eq-bar" : "h-2"}`} style={{ animationDelay: `${bar * 120}ms` }} />
                                  ))}
                                </span>
                              ) : (
                                <span className="text-[10.5px] text-faint num">{trackIndex + 1}</span>
                              )}
                            </span>
                            <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => playSegment(segmentIndex, trackIndex)}>
                              <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                              <span className="min-w-0">
                                <span className={`block truncate text-[12.5px] ${isCurrent ? "text-accent" : excluded.includes(track.id) ? "text-faint line-through" : "text-bone"}`}>
                                  {track.title}
                                </span>
                                <span className="block truncate text-[10.5px] text-muted">
                                  {track.eraName} {track.versionLabel ? `· ${track.versionLabel}` : ""}
                                </span>
                              </span>
                            </button>
                            <span className="text-[10px] text-faint num">{formatDuration(track.durationSec)}</span>
                            <button
                              className="rounded px-1.5 py-0.5 text-[10px] text-faint opacity-0 transition-opacity hover:text-accent group-hover:opacity-100"
                              onClick={() => void sendFeedback("avoid", track)}
                            >
                              skip
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                );
              })}
              {!session.tracks.length ? (
                <p className="rounded-[8px] border border-white/8 p-5 text-[12px] text-muted">No playable recordings match these filters. Try another era or turn off discovery.</p>
              ) : null}
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-[10px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Ask the DJ</p>
            <textarea
              rows={3}
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              placeholder="Play underrated WLR V2 tracks for 30 minutes"
            />
            <button className="btn btn-primary btn-sm mt-2 w-full" onClick={parseRequest} disabled={request.trim().length < 3}>
              <IconSpark size={12} /> Build session
            </button>
            <p className="mt-2 text-[10px] leading-relaxed text-faint">
              Requests are matched with rules: era names, mood words, length and discovery. The DJ never invents recordings.
            </p>
          </div>

          <div className="rounded-[10px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-3">Tune the session</p>
            <label className="field mb-3">
              Length · {minutes} min
              <input type="range" min={10} max={120} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
            </label>
            <label className="field mb-3">
              Era
              <select value={era} onChange={(e) => setEra(e.target.value)}>
                <option value="">Any era</option>
                {(erasData?.eras ?? []).map((item) => (
                  <option key={item.id} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="mb-3">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Mood</p>
              <div className="flex gap-1.5">
                {(
                  [
                    { key: "", label: "Balanced" },
                    { key: "aggressive", label: "Aggressive" },
                    { key: "chill", label: "Chill" },
                  ] as const
                ).map((option) => (
                  <button key={option.key} className="chip" data-active={mood === option.key} onClick={() => setMood(option.key)}>
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              className="flex w-full items-center gap-2 rounded-[6px] border border-white/8 px-2.5 py-2 text-left text-[12px] text-muted transition-colors hover:border-white/15 hover:text-bone"
              onClick={() => setDiscover((v) => !v)}
              role="switch"
              aria-checked={discover}
            >
              <span className={`flex h-4 w-4 items-center justify-center rounded border ${discover ? "border-accent bg-accent text-white" : "border-white/25"}`}>
                {discover ? <IconCheck size={10} /> : null}
              </span>
              Only songs I have not heard
            </button>
          </div>

          <div className="rounded-[10px] border border-white/8 p-4 text-[10.5px] leading-relaxed text-faint">
            {me ? (
              <>Your feedback is stored on your account and changes future sessions. Skipped and disliked songs are left out automatically.</>
            ) : (
              <>Sign in to keep DJ feedback. As a guest, feedback applies to this browser session only.</>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function hexToRgb(hex: string): string {
  const clean = hex.replace("#", "");
  const num = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  if (Number.isNaN(num)) return "232 69 44";
  return `${(num >> 16) & 255} ${(num >> 8) & 255} ${num & 255}`;
}
