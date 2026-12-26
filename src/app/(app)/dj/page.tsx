"use client";

import { useMemo, useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import type { EraSummary, Track } from "@/lib/types";
import { Cover, Skeleton, Tag, formatDuration } from "@/components/ui/primitives";
import { IconPlay, IconSpark } from "@/components/ui/icons";

interface DJSession {
  key: string;
  title: string;
  intro: string;
  tracks: Track[];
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
    const params = new URLSearchParams({ minutes: String(minutes) });
    if (era) params.set("era", era);
    if (mood) params.set("mood", mood);
    if (discover) params.set("mode", "discover");
    params.set("nonce", String(nonce));
    return `/api/dj?${params.toString()}`;
  }, [minutes, era, mood, discover, nonce]);

  const { data, loading, reload } = useFetch<{ session: DJSession; hasSignal: boolean }>(query, [query]);
  const { data: erasData } = useFetch<{ eras: EraSummary[] }>("/api/eras");
  const session = data?.session;

  const sendFeedback = async (action: string, track?: Track, extra?: Record<string, unknown>) => {
    await apiSafe("/api/dj", { method: "POST", json: { action, songId: track?.id, guest: player.guestId, ...extra } });
    if (track && (action === "avoid" || action === "less")) setExcluded((prev) => [...prev, track.id]);
    toast(
      action === "more"
        ? "Noted: more like this."
        : action === "less"
          ? "Noted: less like this."
          : action === "avoid"
            ? "Song avoided in future sessions."
            : action === "era"
              ? "Era boosted in your sessions."
              : "Request applied.",
      "success",
    );
    reload();
  };

  /**
   * Natural-language requests. This parser is deterministic and rule based; it
   * maps words to the same controls above. It is not a language model and it
   * never invents songs.
   */
  const parseRequest = () => {
    const text = request.toLowerCase();
    const foundEra = (erasData?.eras ?? []).find((item) => text.includes(item.name.toLowerCase()) || text.includes(item.slug.replace(/-/g, " ")));
    const minuteMatch = text.match(/(\d{1,3})\s*(min|minute)/);
    const wantsNew = /(new|haven.?t heard|unheard|discover)/.test(text);
    const wantsAggressive = /(aggressive|hard|rage|hype)/.test(text);
    const wantsChill = /(chill|calm|slow|night|sleep)/.test(text);

    if (minuteMatch) setMinutes(Math.min(120, Number(minuteMatch[1])));
    if (foundEra) setEra(foundEra.slug);
    setDiscover(wantsNew);
    setMood(wantsAggressive ? "aggressive" : wantsChill ? "chill" : "");
    setNonce((n) => n + 1);
    toast("Session rebuilt from your request.", "success");
  };

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow flex items-center gap-1.5">
        <IconSpark size={11} /> AI DJ
      </p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone md:text-[52px]">Your Carti DJ</h1>
      <p className="mt-2 max-w-[62ch] text-[12.5px] leading-relaxed text-muted">
        Sessions come from your own listening: plays, completions, skips, likes, favorite eras and DJ feedback. No paid API is needed for this. Every
        suggestion is a real recording from the vault with a playable source.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {loading || !session ? (
            <div className="space-y-2">
              <Skeleton className="h-28 w-full" />
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <>
              <div className="rounded-[6px] border border-white/10 bg-surface/40 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="eyebrow">Session</p>
                    <h2 className="display mt-1 text-[30px] leading-none text-bone">{session.title}</h2>
                    <p className="mt-2 max-w-[62ch] text-[12px] leading-relaxed text-muted">{session.intro}</p>
                  </div>
                  <button className="play-fab h-12 w-12" onClick={() => void player.playQueue(session.tracks, 0, `AI DJ · ${session.title}`)} aria-label="Start session">
                    <IconPlay size={18} />
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  <Tag tone="gold">{session.tracks.length} songs</Tag>
                  <Tag>{Math.round(session.tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0) / 60)} min</Tag>
                  {data?.hasSignal ? <Tag tone="moss">Personalised</Tag> : <Tag>Vault rotation</Tag>}
                  {discover ? <Tag tone="accent">Discovery</Tag> : null}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className="btn btn-sm" onClick={() => void sendFeedback("more", session.tracks[0])}>
                    More like this
                  </button>
                  <button className="btn btn-sm" onClick={() => void sendFeedback("less", session.tracks[0])}>
                    Less like this
                  </button>
                  <button className="btn btn-sm" onClick={() => void sendFeedback("era", undefined, { eraId: session.tracks[0]?.eraId })}>
                    More from this era
                  </button>
                  <button className="btn btn-sm" onClick={() => [setDiscover(true), setNonce((n) => n + 1)]}>
                    Surprise me
                  </button>
                  <button className="btn btn-sm" onClick={() => void sendFeedback("avoid", session.tracks[0])}>
                    Avoid this song
                  </button>
                  <button className="btn btn-sm" onClick={() => setNonce((n) => n + 1)}>
                    Reshuffle session
                  </button>
                </div>
              </div>

              <div className="mt-4 rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
                <ol>
                  {session.tracks.map((track, i) => (
                    <li key={track.id} className="row-hover group flex items-center gap-2.5 rounded px-2 py-2">
                      <span className="w-4 text-right text-[10px] text-faint num">{i + 1}</span>
                      <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => void player.playQueue(session.tracks, i, `AI DJ · ${session.title}`)}>
                        <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                        <span className="min-w-0">
                          <span className={`block truncate text-[12.5px] ${excluded.includes(track.id) ? "text-faint line-through" : "text-bone"}`}>{track.title}</span>
                          <span className="block truncate text-[10.5px] text-muted">
                            {track.eraName} {track.versionLabel ? `· ${track.versionLabel}` : ""}
                          </span>
                        </span>
                      </button>
                      <span className="text-[10px] text-faint num">{formatDuration(track.durationSec)}</span>
                      <button className="text-[10px] text-faint opacity-0 group-hover:opacity-100 hover:text-accent" onClick={() => void sendFeedback("avoid", track)}>
                        avoid
                      </button>
                    </li>
                  ))}
                </ol>
                {!session.tracks.length ? (
                  <p className="p-4 text-[12px] text-muted">
                    No playable recordings match these filters. Try another era or turn off discovery.
                  </p>
                ) : null}
              </div>
            </>
          )}
        </div>

        <aside className="space-y-5">
          <div className="rounded-[5px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Ask for a session</p>
            <textarea
              rows={3}
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              placeholder="Play underrated WLR V2 tracks for 30 minutes"
            />
            <button className="btn btn-primary btn-sm mt-2 w-full" onClick={parseRequest} disabled={request.trim().length < 3}>
              Build session
            </button>
            <p className="mt-2 text-[10px] leading-relaxed text-faint">
              Requests are matched with rules: era names, mood words, duration and discovery. The DJ never invents recordings.
            </p>
          </div>

          <div className="rounded-[5px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Controls</p>
            <label className="field mb-3">
              Length: {minutes} min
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
            <label className="field mb-3">
              Mood
              <select value={mood} onChange={(e) => setMood(e.target.value as Mood)}>
                <option value="">Balanced</option>
                <option value="aggressive">Aggressive</option>
                <option value="chill">Chill</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={discover} onChange={(e) => setDiscover(e.target.checked)} />
              Only songs I have not heard
            </label>
            <button className="btn btn-sm mt-3 w-full" onClick={() => setNonce((n) => n + 1)}>
              Rebuild session
            </button>
          </div>

          <div className="rounded-[5px] border border-white/8 p-4 text-[10.5px] leading-relaxed text-faint">
            {me ? (
              <>Feedback is stored on your account and changes future sessions.</>
            ) : (
              <>Sign in to keep DJ feedback. As a guest, feedback applies to this browser session only.</>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
