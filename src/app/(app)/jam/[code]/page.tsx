"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { api, apiSafe } from "@/lib/client/api";
import { useFetch, useLocalStorage } from "@/lib/client/hooks";
import type { Track } from "@/lib/types";
import { Cover, EmptyState, Skeleton, Tag, formatDuration, useDebounced } from "@/components/ui/primitives";
import { IconCheck, IconPlay, IconQueue, IconUsers } from "@/components/ui/icons";

interface JamSettings {
  allowGuestAdd: boolean;
  allowGuestSkip: boolean;
  allowGuestControl: boolean;
  isPublic: boolean;
  maxParticipants: number;
}

interface JamState {
  playing: boolean;
  trackId: number | null;
  positionMs: number;
  updatedAt: number;
  queue: { songId: number; votes: number; addedBy: string }[];
  version: number;
}

interface JamRoom {
  id: string;
  code: string;
  name: string;
  host_id: number | null;
  host_name: string;
  settings: JamSettings;
  state: JamState;
  participants: { participant_id: string; name: string; role: string }[];
  track: Track | null;
  queue: { songId: number; votes: number; addedBy: string; track: Track }[];
}

export default function JamRoomPage() {
  const params = useParams<{ code: string }>();
  const code = String(params.code).toUpperCase();
  const router = useRouter();
  const { me } = useAuth();
  const { toast } = useToast();
  const player = usePlayer();
  const [guestName, setGuestName] = useLocalStorage<string>("cv:jam-name", "");
  const [participantId] = useState(() => (typeof window === "undefined" ? "" : localStorage.getItem("cv:jam-id") ?? (() => {
    const id = crypto.randomUUID();
    localStorage.setItem("cv:jam-id", id);
    return id;
  })()));
  const [room, setRoom] = useState<JamRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 250);
  const [results, setResults] = useState<Track[]>([]);
  const [connected, setConnected] = useState(false);
  const hostToken = typeof window !== "undefined" ? localStorage.getItem(`cv:jam-host-${code}`) ?? "" : "";
  const isHost = Boolean((hostToken && room?.id === hostToken) || (me && room?.host_id === me.id));
  const syncingRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef(player);
  playerRef.current = player;
  const isHostRef = useRef(false);
  isHostRef.current = isHost;
  const followRef = useRef<(next: JamRoom) => Promise<void>>(async () => undefined);
  const roomName = me?.displayName || me?.username || guestName || "Guest";

  const load = useCallback(async () => {
    const res = await apiSafe<{ room: JamRoom }>(`/api/jam/rooms/${code}`);
    if (!res?.room) {
      setError("This Jam has ended or never existed.");
    } else {
      setRoom(res.room);
      setError(null);
    }
    setLoading(false);
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!debounced) {
      setResults([]);
      return;
    }
    void apiSafe<{ tracks: Track[] }>(`/api/tracks?q=${encodeURIComponent(debounced)}&limit=8`).then((res) => setResults(res?.tracks ?? []));
  }, [debounced]);

  /* websocket: server pushes room state; clients follow the host */
  useEffect(() => {
    if (!participantId) return;
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(
      `${protocol}://${window.location.host}/api/jam/ws?code=${code}&participantId=${participantId}&name=${encodeURIComponent(roomName)}`,
    );
    wsRef.current = ws;
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as { type: string; room?: JamRoom; participants?: JamRoom["participants"] };
        if (message.type === "closed") {
          setError("The host closed this Jam.");
          return;
        }
        if (message.type === "state" && message.room) {
          const next = message.room;
          setRoom((prev) => (prev ? { ...prev, ...next, track: next.track ?? prev.track } : next));
          void followRef.current(next);
        }
        if (message.type === "presence" && message.participants) {
          setRoom((prev) => (prev ? { ...prev, participants: message.participants! } : prev));
        }
      } catch {
        /* ignore malformed frames */
      }
    };
    const ping = setInterval(() => {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: "ping" }));
    }, 15_000);
    return () => {
      clearInterval(ping);
      ws.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, participantId, roomName]);

  const followHost = async (next: JamRoom) => {
    const p = playerRef.current;
    if (isHostRef.current || !next.track || !next.state) return;
    if (syncingRef.current) return;
    syncingRef.current = true;
    try {
      const target = next.state.trackId;
      if (target && p.current?.id !== target) {
        const track = next.track;
        await p.playQueue([track], 0, `Jam ${code}`);
        const drift = (next.state.positionMs ?? 0) / 1000;
        if (drift > 0.5) p.seek(drift);
        if (!next.state.playing) p.seek(drift);
      } else {
        const expected = (next.state.positionMs ?? 0) / 1000 + (next.state.playing ? (Date.now() - next.state.updatedAt) / 1000 : 0);
        if (Math.abs(p.position - expected) > 2.5) p.seek(Math.max(0, expected));
        if (next.state.playing && !p.playing) await p.toggle();
        if (!next.state.playing && p.playing) await p.toggle();
      }
    } finally {
      syncingRef.current = false;
    }
  };
  followRef.current = followHost;

  /* Poll the room as a fallback. WebSockets do not work on Vercel, so guests
     still need the room state when the socket cannot connect. */
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      const res = await apiSafe<{ room: JamRoom }>(`/api/jam/rooms/${code}`);
      if (stopped || !res?.room) return;
      const next = res.room;
      setRoom((prev) => (prev ? { ...prev, ...next, track: next.track ?? prev.track } : next));
      void followRef.current(next);
    };
    const interval = setInterval(() => void tick(), 2500);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [code]);

  /* host publishes its playback state */
  useEffect(() => {
    if (!isHost || !room) return;
    const send = async () => {
      const p = playerRef.current;
      await apiSafe(`/api/jam/rooms/${code}`, {
        method: "POST",
        json: {
          action: "state",
          hostToken,
          participantId,
          name: roomName,
          playing: p.playing,
          trackId: p.current?.id ?? null,
          positionMs: Math.round(p.position * 1000),
        },
      });
    };
    const interval = setInterval(() => void send(), 3500);
    void send();
    return () => clearInterval(interval);
    // Only the room identity is in the deps: the send function reads live
    // player values through a ref, so position updates do not flood the API.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, Boolean(room), code, participantId, roomName, hostToken]);

  const action = async (payload: Record<string, unknown>) => {
    try {
      await api(`/api/jam/rooms/${code}`, {
        method: "POST",
        json: { participantId, name: roomName, hostToken, ...payload },
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : "That action is not allowed in this Jam.", "error");
      return;
    }
    await load();
  };

  const queueAction = async (track: Track) => {
    await action({ action: "queue.add", songId: track.id });
    setQuery("");
    setResults([]);
  };

  const copyInvite = async () => {
    await navigator.clipboard.writeText(window.location.href);
    toast("Invite link copied.", "success");
  };

  const participants = useMemo(() => room?.participants ?? [], [room]);

  if (loading) {
    return (
      <div className="px-4 py-8 md:px-8">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="mt-4 h-40 w-full" />
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="px-4 py-16 md:px-8">
        <EmptyState
          title="Jam unavailable"
          body={error ?? "This Jam has ended."}
          action={
            <Link href="/jam" className="btn btn-sm">
              Back to Jam
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-1.5">
            <IconUsers size={11} /> Jam · {connected ? "live" : "reconnecting"} · code {room.code}
          </p>
          <h1 className="display mt-2 text-[38px] leading-none text-bone">{room.name}</h1>
          <p className="mt-1.5 text-[11.5px] text-muted">
            Host {room.host_name} · {participants.length} listening {room.settings.isPublic ? "· Public" : "· Private"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => void copyInvite()}>
            Copy invite link
          </button>
          {isHost ? (
            <button
              className="btn btn-sm text-accent"
              onClick={async () => {
                if (!confirm("Close this Jam for everyone?")) return;
                await apiSafe(`/api/jam/rooms/${code}`, { method: "DELETE" });
                router.push("/jam");
              }}
            >
              Close Jam
            </button>
          ) : (
            <button
              className="btn btn-sm"
              onClick={async () => {
                await action({ action: "leave" });
                localStorage.removeItem("cv:jam-session");
                router.push("/jam");
              }}
            >
              Leave
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <div className="rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Now playing on this Jam</p>
            {room.track ? (
              <div className="flex items-center gap-3">
                <Cover era={room.track.eraName} cover={room.track.cover} accent={room.track.accent} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] text-bone">{room.track.title}</p>
                  <p className="truncate text-[11px] text-muted">
                    {room.track.eraName} {room.track.versionLabel ? `· ${room.track.versionLabel}` : ""}
                  </p>
                  <p className="mt-1 text-[10.5px] text-faint num">
                    {room.state.playing ? "Playing" : "Paused"} · {formatDuration((room.state.positionMs ?? 0) / 1000)}
                  </p>
                </div>
                <button
                  className="play-fab h-11 w-11"
                  onClick={() =>
                    void player.playQueue([room.track!], 0, `Jam ${code}`).then(() => {
                      const at = (room.state.positionMs ?? 0) / 1000;
                      if (at > 0.5) player.seek(at);
                    })
                  }
                  aria-label="Listen in this tab"
                >
                  <IconPlay size={16} />
                </button>
              </div>
            ) : (
              <p className="text-[12px] text-muted">No track selected yet. The host starts the session.</p>
            )}
            {!isHost ? (
              <p className="mt-3 text-[10.5px] leading-relaxed text-faint">
                Playback follows the host within a few seconds. Your own play state in this tab is corrected to match the room.
              </p>
            ) : (
              <p className="mt-3 text-[10.5px] leading-relaxed text-faint">
                You are the host. Playback from this tab sets the room. Skip with the buttons below.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {isHost ? (
                <>
                  <button className="btn btn-sm" onClick={() => void action({ action: "skip-current" })}>
                    Skip current
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void action({ action: "settings", allowGuestAdd: !room.settings.allowGuestAdd })}
                  >
                    Guests add songs: {room.settings.allowGuestAdd ? "on" : "off"}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void action({ action: "settings", allowGuestSkip: !room.settings.allowGuestSkip })}
                  >
                    Guests skip: {room.settings.allowGuestSkip ? "on" : "off"}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void action({ action: "settings", isPublic: !room.settings.isPublic })}
                  >
                    {room.settings.isPublic ? "Make private" : "Make public"}
                  </button>
                </>
              ) : (
                <button className="btn btn-sm" onClick={() => void action({ action: "skip-current" })}>
                  Request skip
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2 flex items-center gap-1.5">
              <IconQueue size={11} /> Shared queue
            </p>
            {room.queue.length ? (
              <ol className="space-y-1">
                {room.queue.map((item, index) => (
                  <li key={`${item.songId}-${index}`} className="row-hover flex items-center gap-2 rounded px-1 py-1.5">
                    <span className="w-4 text-[10px] text-faint num">{index + 1}</span>
                    <Cover era={item.track.eraName} cover={item.track.cover} accent={item.track.accent} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] text-bone">{item.track.title}</span>
                      <span className="block truncate text-[10px] text-muted">
                        {item.track.eraName} · added by {item.addedBy}
                      </span>
                    </span>
                    <span className="text-[10px] text-faint num">{item.votes} votes</span>
                    <button className="btn btn-ghost btn-sm btn-icon" onClick={() => void action({ action: "vote", index })} aria-label="Vote up">
                      ↑
                    </button>
                    <button className="btn btn-ghost btn-sm btn-icon" onClick={() => void action({ action: "vote", index, direction: -1 })} aria-label="Vote down">
                      ↓
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-[12px] text-muted">The queue is empty.</p>
            )}
          </div>

          <div className="mt-4 rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Add a song</p>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the catalogue" />
            {results.length ? (
              <div className="mt-2 space-y-1">
                {results.map((track) => (
                  <button
                    key={track.id}
                    className="row-hover flex w-full items-center gap-2 rounded px-1 py-1.5 text-left"
                    onClick={() => void queueAction(track)}
                  >
                    <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] text-bone">{track.title}</span>
                      <span className="block truncate text-[10px] text-muted">{track.eraName}</span>
                    </span>
                    <Tag>{track.audioStatus === "ready" ? "Playable" : "No audio"}</Tag>
                  </button>
                ))}
              </div>
            ) : null}
            {!room.settings.allowGuestAdd && !isHost ? (
              <p className="mt-2 text-[10.5px] text-faint">The host turned off guest additions.</p>
            ) : null}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-[6px] border border-white/10 bg-surface/40 p-4">
            <p className="eyebrow mb-2">Listening now · {participants.length}</p>
            <div className="space-y-1.5">
              {participants.map((person) => (
                <div key={person.participant_id} className="flex items-center gap-2 text-[11.5px]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/8 text-[9px] uppercase">
                    {person.name.slice(0, 1)}
                  </span>
                  <span className="truncate text-bone">{person.name}</span>
                  {person.role === "host" ? <span className="tag tag-accent">Host</span> : null}
                  {isHost && person.participant_id !== participantId && Number(person.participant_id) ? (
                    <button
                      className="ml-auto text-[10px] text-faint hover:text-bone"
                      onClick={() => void action({ action: "transfer-host", userId: Number(person.participant_id) })}
                    >
                      make host
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[6px] border border-white/8 p-4 text-[10.5px] leading-relaxed text-faint">
            <p className="text-bone">How sync works</p>
            <p className="mt-1">
              The host publishes playback to the server every 4 seconds and on every change. The server stores a versioned room state and pushes it over
              a WebSocket. Each listener corrects drift beyond 2.5 seconds, so a rejoin lands in the right place.
            </p>
          </div>

          {!me ? (
            <div className="rounded-[6px] border border-white/8 p-4">
              <p className="eyebrow mb-1">Your name</p>
              <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Guest name" maxLength={40} />
              <p className="mt-1 text-[10px] text-faint">Saved in this browser.</p>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <IconCheck size={12} className="text-moss" /> Signed in as {me.username}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
