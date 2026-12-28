"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AudioEngine, DEFAULT_SETTINGS, type AudioSettings } from "@/components/player/engine";
import type { PlayableTrack, Track } from "@/lib/types";
import { apiSafe } from "@/lib/client/api";
import { installSfx } from "@/components/ui/sfx";

/* ----------------------------- toast ------------------------------------ */

interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "error" | "success";
}

interface ToastContextValue {
  toast: (message: string, tone?: ToastItem["tone"]) => void;
  dismiss: (id: number) => void;
  items: ToastItem[];
}

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const toast = useCallback((message: string, tone: ToastItem["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4200);
  }, []);
  const dismiss = useCallback((id: number) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  return (
    <ToastContext.Provider value={{ toast, dismiss, items }}>
      {children}
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-[120] flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4 md:bottom-28">
        {items.map((item) => (
          <button
            key={item.id}
            onClick={() => dismiss(item.id)}
            className="rise pointer-events-auto w-full rounded-[5px] border border-white/12 bg-surface-3/95 px-4 py-2.5 text-left text-[12.5px] shadow-xl backdrop-blur"
            style={{ borderLeft: `2px solid ${item.tone === "error" ? "#e8452c" : item.tone === "success" ? "#7f9a86" : "#c8a25a"}` }}
          >
            {item.message}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast outside provider");
  return ctx;
}

/* ------------------------------ auth ------------------------------------ */

export interface Me {
  id: number;
  username: string;
  displayName: string | null;
  bio?: string | null;
  role: string;
  avatar: string | null;
  email: string | null;
  privacy: Record<string, boolean>;
  permissions: string[];
  createdAt: string;
}

interface AuthContextValue {
  me: Me | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const data = await apiSafe<{ user: Me | null }>("/api/auth/me");
    setMe(data?.user ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await apiSafe("/api/auth/logout", { method: "POST" });
    setMe(null);
  }, []);

  return <AuthContext.Provider value={{ me, loading, refresh, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}

/* ----------------------------- player ----------------------------------- */

export type RepeatMode = "off" | "all" | "one";

interface Preset {
  id?: number;
  name: string;
  data: AudioSettings;
}

interface PlayerContextValue {
  current: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  position: number;
  duration: number;
  buffered: number;
  loading: boolean;
  error: string | null;
  settings: AudioSettings;
  updateSettings: (patch: Partial<AudioSettings>) => void;
  resetSettings: () => void;
  presets: Preset[];
  savePreset: (name: string) => Promise<void>;
  deletePreset: (name: string) => Promise<void>;
  playQueue: (tracks: Track[], startIndex?: number, label?: string) => Promise<void>;
  playTrack: (track: Track, contextQueue?: Track[]) => Promise<void>;
  toggle: () => Promise<void>;
  pause: () => void;
  next: () => Promise<void>;
  prev: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  shuffle: boolean;
  setShuffle: (v: boolean) => void;
  repeat: RepeatMode;
  setRepeat: (v: RepeatMode) => void;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  queueOpen: boolean;
  setQueueOpen: (v: boolean) => void;
  lyricsOpen: boolean;
  setLyricsOpen: (v: boolean) => void;
  addToQueue: (tracks: Track[]) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  contextLabel: string;
  liked: Set<number>;
  isLiked: (id: number) => boolean;
  toggleLike: (track: Track) => Promise<void>;
  analyser: AnalyserNode | null;
  playableInfo: PlayableTrack | null;
  guestId: string;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const SETTINGS_KEY = "cv:audio-settings";
const PLAYER_KEY = "cv:player-state";

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const { me } = useAuth();

  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(-1);
  const [current, setCurrent] = useState<Track | null>(null);
  const [playableInfo, setPlayableInfo] = useState<PlayableTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AudioSettings>(DEFAULT_SETTINGS);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [expanded, setExpanded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [contextLabel, setContextLabel] = useState("");
  const [liked, setLiked] = useState<Set<number>>(new Set());
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [guestId] = useState(() => {
    if (typeof window === "undefined") return "";
    const existing = localStorage.getItem("cv:guest");
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem("cv:guest", id);
    return id;
  });

  const engineRef = useRef<AudioEngine | null>(null);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(-1);
  const repeatRef = useRef<RepeatMode>("off");
  const shuffleRef = useRef(false);
  const settingsRef = useRef<AudioSettings>(DEFAULT_SETTINGS);
  const sessionRef = useRef<{ trackId: number; started: number; ms: number; sent: boolean } | null>(null);
  const infoCache = useRef(new Map<number, PlayableTrack>());
  const restoredRef = useRef(false);

  queueRef.current = queue;
  indexRef.current = index;
  repeatRef.current = repeat;
  shuffleRef.current = shuffle;
  settingsRef.current = settings;

  /* ------------------------- persistence ---------------------------- */
  useEffect(() => {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Partial<AudioSettings>;
        setSettings((prev) => ({ ...prev, ...parsed, eqGains: parsed.eqGains?.length === 10 ? parsed.eqGains : prev.eqGains }));
      } catch {
        /* ignore corrupt settings */
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => installSfx(), []);

  useEffect(() => {
    void apiSafe<{ presets: Preset[] }>("/api/presets").then((data) => {
      if (data?.presets) setPresets(data.presets);
    });
  }, [me?.id]);

  useEffect(() => {
    void apiSafe<{ liked: number[] }>("/api/likes/ids").then((data) => {
      if (data?.liked) setLiked(new Set(data.liked));
    });
  }, [me?.id]);

  /* -------------------------- engine -------------------------------- */
  const advanceRef = useRef<(direction: 1 | -1 | "auto") => Promise<void>>(async () => undefined);

  const persistState = useCallback(() => {
    const snapshot = {
      queue: queueRef.current.slice(0, 200),
      index: indexRef.current,
      position: engineRef.current?.getPosition() ?? 0,
      label: contextLabel,
      at: Date.now(),
    };
    try {
      localStorage.setItem(PLAYER_KEY, JSON.stringify(snapshot));
    } catch {
      /* storage full */
    }
  }, [contextLabel]);

  const handleError = useCallback(
    async (message: string) => {
      setError(message);
      // The song is fine, the browser only wants a tap. Do not skip it.
      if (/tap play/i.test(message)) return;
      toast(message, "error");
      const list = queueRef.current;
      if (list.length > indexRef.current + 1) {
        await advanceRef.current("auto");
      }
    },
    [toast],
  );

  useEffect(() => {
    const engine = new AudioEngine({
      onState: (state) => {
        setPlaying(state.playing);
        setPosition(state.position);
        setDuration(state.duration);
        setBuffered(state.buffered);
        setLoading(state.loading);
      },
      onEnded: () => {
        void finalizeSession(true);
        void advanceRef.current("auto");
      },
      onError: (message) => {
        void handleError(message);
      },
      onSourceChange: (trackKey) => {
        const id = Number(trackKey.split(":")[0]);
        if (Number.isFinite(id)) {
          void apiSafe(`/api/tracks/${id}/source-used`, { method: "POST", json: { url: "" } });
        }
      },
    });
    engineRef.current = engine;
    engine.updateSettings(settingsRef.current);
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
    if (engineRef.current) setAnalyser(engineRef.current.getAnalyser());
  }, [settings]);

  /* Mobile browsers suspend audio when the app goes to the background, and
     they block a play() that came after a network wait. Resume the context and
     retry a blocked play on the next tap, key press or when the tab returns. */
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === "visible" || document.visibilityState === undefined) {
        void engineRef.current?.resumeContext();
      }
    };
    const retry = () => {
      void engineRef.current?.retryIfBlocked().then((started) => {
        if (started) setError(null);
      });
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("pointerdown", retry);
    window.addEventListener("keydown", retry);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pointerdown", retry);
      window.removeEventListener("keydown", retry);
    };
  }, []);

  const finalizeSession = useCallback(
    async (completed: boolean) => {
      const session = sessionRef.current;
      sessionRef.current = null;
      if (!session || session.sent || session.ms < 15_000) return;
      session.sent = true;
      await apiSafe(`/api/tracks/${session.trackId}/played`, {
        method: "POST",
        json: {
          msPlayed: session.ms,
          completed,
          source: navigator.onLine ? "stream" : "offline",
          device: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "mobile" : "desktop",
          sessionKey: guestId,
        },
      });
      window.dispatchEvent(new CustomEvent("cv:played"));
    },
    [guestId],
  );

  const resolveTrack = useCallback(async (track: Track): Promise<PlayableTrack | null> => {
    const cached = infoCache.current.get(track.id);
    if (cached && cached.sources.length) return cached;
    const info = await apiSafe<PlayableTrack>(`/api/tracks/${track.id}/play`);
    if (info) infoCache.current.set(track.id, info);
    return info ?? null;
  }, []);

  const startTrack = useCallback(
    async (track: Track, newIndex: number, autoplay: boolean, startAt = 0): Promise<void> => {
      const previous = sessionRef.current;
      if (previous) void finalizeSession(false);
      setError(null);
      setLoading(true);
      setIndex(newIndex);
      indexRef.current = newIndex;
      setCurrent(track);
      setDuration(track.durationSec ?? 0);
      setPosition(startAt);

      if (track.audioStatus === "unavailable" || track.audioStatus === "external_only") {
        setLoading(false);
        setPlayableInfo(null);
        const info = await resolveTrack(track);
        setPlayableInfo(info);
        setError(
          info?.externalLinks.length
            ? "No stream is available for this recording. Open source links to check the tracker."
            : "No audio is available for this recording.",
        );
        return;
      }

      const info = await resolveTrack(track);
      setPlayableInfo(info);
      const urls = info?.sources.map((s) => s.url) ?? [];
      if (!urls.length) {
        setLoading(false);
        setError("No stream is available for this recording.");
        return;
      }
      sessionRef.current = { trackId: track.id, started: Date.now(), ms: startAt * 1000, sent: false };
      const engine = engineRef.current;
      if (!engine) return;
      const crossfade = settingsRef.current.crossfadeSec;
      if (autoplay && crossfade > 0 && engine.isPlaying() && startAt === 0) {
        await engine.crossfadeTo(urls, `${track.id}:0`, crossfade);
      } else {
        await engine.load(urls, `${track.id}:0`, autoplay, startAt);
      }
      setLoading(false);
      updateMediaSession(track, info);
      void apiSafe("/api/now-playing", { method: "POST", json: { trackId: track.id } });
      persistState();
    },
    [finalizeSession, resolveTrack, persistState],
  );

  const startTrackRef = useRef(startTrack);
  startTrackRef.current = startTrack;

  useEffect(() => {
    advanceRef.current = async (direction) => {
      const list = queueRef.current;
      if (!list.length) return;
      const currentIndex = indexRef.current;
      if (direction === "auto" && repeatRef.current === "one") {
        engineRef.current?.seek(0);
        void engineRef.current?.play();
        return;
      }
      let nextIndex: number;
      if (shuffleRef.current && direction === "auto") {
        if (list.length === 1) nextIndex = 0;
        else {
          do {
            nextIndex = Math.floor(Math.random() * list.length);
          } while (nextIndex === currentIndex);
        }
      } else if (direction === -1) {
        nextIndex = currentIndex - 1;
        if (nextIndex < 0) nextIndex = repeatRef.current === "all" ? list.length - 1 : 0;
      } else {
        nextIndex = currentIndex + 1;
        if (nextIndex >= list.length) nextIndex = repeatRef.current === "all" ? 0 : -1;
      }
      if (nextIndex < 0) {
        engineRef.current?.pause();
        setPlaying(false);
        return;
      }
      await startTrackRef.current(list[nextIndex], nextIndex, true);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (engineRef.current?.isPlaying()) {
        persistState();
        const session = sessionRef.current;
        if (session) session.ms = (engineRef.current?.getPosition() ?? 0) * 1000;
      }
    }, 5000);
    return () => clearInterval(id);
  }, [persistState]);

  /* restore last session (paused) */
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const raw = localStorage.getItem(PLAYER_KEY);
    if (!raw) return;
    try {
      const snapshot = JSON.parse(raw) as { queue: Track[]; index: number; position: number; label: string };
      if (!snapshot.queue?.length || snapshot.index < 0) return;
      setQueue(snapshot.queue);
      queueRef.current = snapshot.queue;
      setIndex(snapshot.index);
      indexRef.current = snapshot.index;
      setCurrent(snapshot.queue[snapshot.index] ?? null);
      setPosition(snapshot.position ?? 0);
      setContextLabel(snapshot.label ?? "");
      setDuration(snapshot.queue[snapshot.index]?.durationSec ?? 0);
    } catch {
      /* ignore */
    }
  }, []);

  /* preload next for gapless playback */
  useEffect(() => {
    if (!playing) return;
    const nextTrack = queue[index + 1];
    if (!nextTrack) return;
    const t = setInterval(() => {
      const dur = engineRef.current?.getDuration() ?? 0;
      const pos = engineRef.current?.getPosition() ?? 0;
      if (dur > 0 && dur - pos < 12) {
        void resolveTrack(nextTrack).then((info) => {
          const urls = info?.sources.map((s) => s.url) ?? [];
          if (urls.length) engineRef.current?.preload(urls);
        });
      }
    }, 3000);
    return () => clearInterval(t);
  }, [playing, queue, index, resolveTrack]);

  const playQueue = useCallback(
    async (tracks: Track[], startIndex = 0, label = "") => {
      const list = tracks.filter(Boolean);
      if (!list.length) return;
      setQueue(list);
      queueRef.current = list;
      setContextLabel(label);
      await startTrack(list[Math.min(startIndex, list.length - 1)], Math.min(startIndex, list.length - 1), true);
    },
    [startTrack],
  );

  const playTrack = useCallback(
    async (track: Track, contextQueue?: Track[]) => {
      const list = contextQueue?.length ? contextQueue : [track];
      const i = Math.max(0, list.findIndex((t) => t.id === track.id));
      await playQueue(list, i, contextLabel);
    },
    [playQueue, contextLabel],
  );

  const toggle = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isPlaying()) {
      engine.pause();
      void finalizeSession(false);
    } else if (current) {
      if (error && playableInfo?.sources.length) {
        await engine.load(
          playableInfo.sources.map((s) => s.url),
          `${current.id}:0`,
          true,
          position,
        );
        setError(null);
      } else if (!engine.getPosition() && !current) {
        return;
      } else {
        await engine.play();
        if (!engineRef.current?.isBlocked()) setError(null);
        if (!sessionRef.current) sessionRef.current = { trackId: current.id, started: Date.now(), ms: 0, sent: false };
      }
    }
  }, [current, error, playableInfo, position, finalizeSession]);

  const pause = useCallback(() => {
    engineRef.current?.pause();
    void finalizeSession(false);
  }, [finalizeSession]);

  const next = useCallback(async () => {
    if (position > 3) {
      engineRef.current?.seek(0);
      return;
    }
    await advanceRef.current(1);
  }, [position]);

  const prev = useCallback(async () => {
    if (position > 3) {
      engineRef.current?.seek(0);
      return;
    }
    await advanceRef.current(-1);
  }, [position]);

  const seek = useCallback((seconds: number) => {
    engineRef.current?.seek(seconds);
    setPosition(seconds);
  }, []);

  const setVolume = useCallback((value: number) => {
    setSettings((prev) => ({ ...prev, volume: Math.max(0, Math.min(1, value)), muted: false }));
  }, []);

  const toggleMute = useCallback(() => {
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const updateSettings = useCallback((patch: Partial<AudioSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    toast("Audio settings reset to default.", "success");
  }, [toast]);

  const savePreset = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const data = await apiSafe<{ presets: Preset[] }>("/api/presets", {
        method: "POST",
        json: { name: trimmed, data: settingsRef.current },
      });
      if (data?.presets) {
        setPresets(data.presets);
        toast(`Saved preset “${trimmed}”.`, "success");
      } else {
        toast("Sign in to save presets across devices.", "error");
      }
    },
    [toast],
  );

  const deletePreset = useCallback(async (name: string) => {
    const data = await apiSafe<{ presets: Preset[] }>(`/api/presets?name=${encodeURIComponent(name)}`, { method: "DELETE" });
    if (data?.presets) setPresets(data.presets);
  }, []);

  const toggleLike = useCallback(
    async (track: Track) => {
      if (!me) {
        toast("Sign in to save songs to your library.", "info");
        return;
      }
      const isOn = liked.has(track.id);
      setLiked((prev) => {
        const nextSet = new Set(prev);
        if (isOn) nextSet.delete(track.id);
        else nextSet.add(track.id);
        return nextSet;
      });
      const res = await apiSafe<{ liked: number[] }>("/api/likes", { method: "POST", json: { songId: track.id } });
      if (res?.liked) setLiked(new Set(res.liked));
      toast(isOn ? "Removed from Liked Songs." : "Added to Liked Songs.", "success");
      window.dispatchEvent(new CustomEvent("cv:library-changed"));
    },
    [liked, me, toast],
  );

  const addToQueue = useCallback(
    (tracks: Track[]) => {
      if (!tracks.length) return;
      setQueue((prev) => {
        const nextQueue = [...prev, ...tracks];
        queueRef.current = nextQueue;
        return nextQueue;
      });
      toast(tracks.length === 1 ? "Added to queue." : `${tracks.length} songs added to queue.`, "success");
    },
    [toast],
  );

  const removeFromQueue = useCallback((target: number) => {
    setQueue((prev) => {
      const nextQueue = prev.filter((_, i) => i !== target);
      queueRef.current = nextQueue;
      if (target < indexRef.current) {
        setIndex((i) => i - 1);
        indexRef.current -= 1;
      }
      return nextQueue;
    });
  }, []);

  const clearQueue = useCallback(() => {
    setQueue(current ? [current] : []);
    queueRef.current = current ? [current] : [];
    setIndex(current ? 0 : -1);
  }, [current]);

  /* media session + keyboard shortcuts */
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.setActionHandler("play", () => void toggle());
    navigator.mediaSession.setActionHandler("pause", () => engineRef.current?.pause());
    navigator.mediaSession.setActionHandler("nexttrack", () => void advanceRef.current(1));
    navigator.mediaSession.setActionHandler("previoustrack", () => void advanceRef.current(-1));
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (details.seekTime != null) seek(details.seekTime);
    });
    return () => {
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
      navigator.mediaSession.setActionHandler("nexttrack", null);
      navigator.mediaSession.setActionHandler("previoustrack", null);
      navigator.mediaSession.setActionHandler("seekto", null);
    };
  }, [toggle, seek]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !duration) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        position: Math.min(position, duration),
        playbackRate: settings.speed,
      });
    } catch {
      /* ignore */
    }
  }, [position, duration, settings.speed]);

  /* desktop Discord Rich Presence bridge: the Electron shell polls the API */
  useEffect(() => {
    const send = () => {
      try {
        const clientId = localStorage.getItem("cv:discord-client-id") || "1586857258476765287";
        const pos = engineRef.current?.getPosition() ?? 0;
        const dur = engineRef.current?.getDuration() || current?.durationSec || 0;
        const startedAt = current ? Date.now() - Math.round(pos * 1000) : null;
        postPresence({
          clientId,
          enabled: Boolean(me?.privacy?.discordRpc),
          details: !current ? "" : me?.privacy?.hideSongTitle ? "Listening on CARTIFM" : `${current.title}${current.versionLabel ? ` · ${current.versionLabel}` : ""}`,
          state: !current ? "" : me?.privacy?.hideEra ? current.artist || "Playboi Carti" : `${current.artist || "Playboi Carti"} · ${current.eraName}`,
          playing: Boolean(current && playing),
          startedAt,
          endsAt: startedAt && dur > 0 ? startedAt + Math.round(dur * 1000) : null,
          cover: current?.cover ? `${window.location.origin}${current.cover}` : "",
          siteUrl: window.location.origin,
        });
      } catch {
        /* storage unavailable */
      }
    };
    send();
    if (!playing) return;
    const id = window.setInterval(send, 15_000);
    return () => window.clearInterval(id);
  }, [current, playing, me?.id, me?.privacy?.discordRpc, me?.privacy?.hideSongTitle, me?.privacy?.hideEra]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.code === "Space") {
        e.preventDefault();
        void toggle();
      } else if (e.code === "ArrowRight" && e.shiftKey) {
        void next();
      } else if (e.code === "ArrowLeft" && e.shiftKey) {
        void prev();
      } else if (e.code === "ArrowRight") {
        seek(Math.min(duration, position + 5));
      } else if (e.code === "ArrowLeft") {
        seek(Math.max(0, position - 5));
      } else if (e.code === "KeyM") {
        toggleMute();
      } else if (e.code === "KeyQ") {
        setQueueOpen((v) => !v);
      } else if (e.code === "Escape" && expanded) {
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, next, prev, seek, duration, position, toggleMute, expanded]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      current,
      queue,
      index,
      playing,
      position,
      duration,
      buffered,
      loading,
      error,
      settings,
      updateSettings,
      resetSettings,
      presets,
      savePreset,
      deletePreset,
      playQueue,
      playTrack,
      toggle,
      pause,
      next,
      prev,
      seek,
      setVolume,
      toggleMute,
      shuffle,
      setShuffle,
      repeat,
      setRepeat,
      expanded,
      setExpanded,
      queueOpen,
      setQueueOpen,
      lyricsOpen,
      setLyricsOpen,
      addToQueue,
      removeFromQueue,
      clearQueue,
      contextLabel,
      liked,
      isLiked: (id: number) => liked.has(id),
      toggleLike,
      analyser,
      playableInfo,
      guestId,
    }),
    [
      current,
      queue,
      index,
      playing,
      position,
      duration,
      buffered,
      loading,
      error,
      settings,
      updateSettings,
      resetSettings,
      presets,
      savePreset,
      deletePreset,
      playQueue,
      playTrack,
      toggle,
      pause,
      next,
      prev,
      seek,
      setVolume,
      toggleMute,
      shuffle,
      repeat,
      expanded,
      queueOpen,
      lyricsOpen,
      addToQueue,
      removeFromQueue,
      clearQueue,
      contextLabel,
      liked,
      toggleLike,
      analyser,
      playableInfo,
      guestId,
    ],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

async function postPresence(payload: Record<string, unknown>) {
  try {
    await fetch("/api/desktop/presence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    /* desktop bridge is optional */
  }
}

function updateMediaSession(track: Track, info: PlayableTrack | null) {
  if (!("mediaSession" in navigator)) return;
  const artwork = info?.cover
    ? [{ src: info.cover, sizes: "512x512" }]
    : [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }];
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist || "Playboi Carti",
    album: track.eraName,
    artwork: artwork as MediaImage[],
  });
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer outside provider");
  return ctx;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <PlayerProvider>{children}</PlayerProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
