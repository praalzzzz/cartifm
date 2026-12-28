"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePlayer } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import { EmptyState, Modal, Spinner, formatDuration } from "@/components/ui/primitives";
import { IconCheck, IconClose, IconLyrics, IconSearch, IconSpark, IconUpload } from "@/components/ui/icons";

interface LyricLine {
  t: number | null;
  e?: number | null;
  text: string;
  words?: { t: number; e?: number; text: string }[];
}

interface LyricsResponse {
  lyrics: { lines: LyricLine[]; synced: boolean; source: string } | null;
}

interface SearchResult {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration: number | null;
  synced: boolean;
  instrumental: boolean;
}

interface SyncJob {
  id: string;
  status: "running" | "done" | "error";
  stage: string;
  message: string;
  progress: number;
  error?: string;
  synced?: boolean;
  applied?: "published" | "pending";
  lines?: number;
}

type Panel = "find" | "submit" | "sync" | null;

export function LyricsPanel({ trackId, onSeek, onCloseFull }: { trackId: number; onSeek: (t: number) => void; onCloseFull?: () => void }) {
  const { position, current } = usePlayer();
  const [data, setData] = useState<LyricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [full, setFull] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [nonce, setNonce] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void apiSafe<LyricsResponse>(`/api/lyrics/${trackId}`).then((res) => {
      if (cancelled) return;
      setData(res ?? { lyrics: null });
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [trackId, nonce]);

  const lines = data?.lyrics?.lines ?? [];
  const synced = Boolean(data?.lyrics?.synced);
  const activeIndex = synced ? lines.reduce((acc, line, i) => (line.t != null && line.t <= position + 0.15 ? i : acc), -1) : -1;
  const wordTimed = lines.some((line) => (line.words?.length ?? 0) > 0);

  useEffect(() => {
    if (activeIndex < 0) return;
    const el = containerRef.current?.querySelector<HTMLElement>(`[data-line="${activeIndex}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIndex, full]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFull(false);
        onCloseFull?.();
      }
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [full, onCloseFull]);

  const lineText = (line: LyricLine) => {
    const words = line.words ?? [];
    if (!synced || !words.length) return line.text || "…";
    return (
      <>
        {words.map((word, wi) => {
          const active = position + 0.02 >= word.t && position < (word.e ?? word.t + 0.5);
          const sung = position + 0.02 >= (word.e ?? word.t + 0.5);
          return (
            <span
              key={wi}
              className={`lyric-word ${active ? "lyric-word-active" : sung ? "lyric-word-sung" : ""}`}
            >
              {word.text}
              {wi < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </>
    );
  };

  const body = (
    <div ref={containerRef} className={`space-y-3 ${full ? "lyric-full text-[22px] leading-[1.4] sm:text-[28px] md:text-[34px]" : "text-[15px] leading-[1.6]"}`}>
      {lines.map((line, i) => {
        const isActive = i === activeIndex;
        const isPast = activeIndex >= 0 && i < activeIndex;
        return (
          <p
            key={i}
            data-line={i}
            onClick={() => line.t != null && onSeek(line.t)}
            className={`lyric-line cursor-pointer ${isActive ? "lyric-line-active font-semibold text-bone" : isPast ? "text-muted/45 hover:text-muted" : "text-muted hover:text-bone/85"} ${
              line.t == null ? "cursor-default" : ""
            }`}
          >
            {lineText(line)}
          </p>
        );
      })}
    </div>
  );

  const header = (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="eyebrow">{synced ? (wordTimed ? "Synced · word timing" : "Synced lyrics") : "Plain lyrics"}</span>
        {synced ? <span className="tag tag-moss">Synced</span> : <span className="tag">Plain</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button className="btn btn-ghost btn-sm" onClick={() => setPanel("find")}>
          <IconSearch size={12} /> Find lyrics
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => setPanel("submit")}>
          <IconLyrics size={12} /> Add lyrics
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => setPanel("sync")}>
          <IconSpark size={12} /> AI sync
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => setFull(true)}>
          Full screen
        </button>
      </div>
    </div>
  );

  return (
    <div>
      {header}

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-[12px] text-muted">
          <Spinner size={13} /> Loading lyrics…
        </div>
      ) : !data?.lyrics || lines.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            title="No lyrics for this recording yet"
            body="Search LRCLIB, paste synced LRC lyrics for admin approval, or run AI sync with Lumina Sync on your PC to time the lyrics word by word."
          />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary btn-sm" onClick={() => setPanel("find")}>
              <IconSearch size={12} /> Find lyrics
            </button>
            <button className="btn btn-sm" onClick={() => setPanel("submit")}>
              <IconLyrics size={12} /> Add community lyrics
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="lyrics-scroll max-h-[42vh] overflow-y-auto pr-1 md:max-h-[52vh]">{body}</div>
          {data.lyrics.source ? <p className="mt-4 text-[10px] text-faint">Source: {data.lyrics.source}</p> : null}
          <p className="mt-1 text-[10px] text-faint">Click a line to jump to it. Lyrics are community and staff contributions reviewed before publishing.</p>
        </>
      )}

      {full && typeof document !== "undefined"
        ? createPortal(
            <div className="lyrics-fullscreen fixed inset-0 z-[100] flex h-[100dvh] w-full flex-col overflow-hidden">
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-black/40 to-black/80" />
              <div className="relative z-10 flex h-14 shrink-0 items-center justify-between px-5 pt-[env(safe-area-inset-top)]">
                <div className="min-w-0">
                  <span className="eyebrow">Lyrics</span>
                  <p className="truncate text-[12px] text-muted">
                    {current?.title} {synced ? "· synced" : ""}
                  </p>
                </div>
                <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setFull(false)} aria-label="Close full screen lyrics">
                  <IconClose size={16} />
                </button>
              </div>
              <div className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-10">
                <div className="mx-auto max-w-[860px]">
                  {lines.length ? body : <p className="text-center text-[15px] text-muted">No lyrics yet.</p>}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      <FindLyricsModal
        open={panel === "find"}
        onClose={() => setPanel(null)}
        songId={trackId}
        defaultTitle={current?.title ?? ""}
        defaultArtist={current?.artist ?? "Playboi Carti"}
        onApplied={() => {
          reload();
        }}
      />
      <SubmitLyricsModal
        open={panel === "submit"}
        onClose={() => setPanel(null)}
        songId={trackId}
        hasLyrics={lines.length > 0}
        onSubmitted={() => setPanel(null)}
      />
      <AutoSyncModal
        open={panel === "sync"}
        onClose={() => setPanel(null)}
        songId={trackId}
        hasLyrics={lines.length > 0}
        onDone={() => reload()}
        onFindLyrics={() => setPanel("find")}
      />
    </div>
  );
}

/* ------------------------------ find lyrics ----------------------------- */

function FindLyricsModal({
  open,
  onClose,
  songId,
  defaultTitle,
  defaultArtist,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  songId: number;
  defaultTitle: string;
  defaultArtist: string;
  onApplied: () => void;
}) {
  const [title, setTitle] = useState(defaultTitle);
  const [artist, setArtist] = useState(defaultArtist);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle);
    setArtist(defaultArtist);
    setResults(null);
    setError(null);
    setMessage(null);
  }, [open, defaultTitle, defaultArtist]);

  const search = async () => {
    setSearching(true);
    setError(null);
    setMessage(null);
    const params = new URLSearchParams();
    if (title.trim()) params.set("title", title.trim());
    if (artist.trim()) params.set("artist", artist.trim());
    const res = await apiSafe<{ results: SearchResult[] }>(`/api/lyrics/search?${params.toString()}`);
    setSearching(false);
    if (!res) {
      setError("LRCLIB did not answer. Check your connection and try again.");
      setResults([]);
      return;
    }
    setResults(res.results);
  };

  const use = async (result: SearchResult) => {
    setApplying(result.id);
    setMessage(null);
    setError(null);
    const res = await apiSafe<{ applied: string; synced: boolean; lines: number }>("/api/lyrics/import", {
      method: "POST",
      json: { songId, id: result.id },
    });
    setApplying(null);
    if (!res) {
      setError("Could not import those lyrics.");
      return;
    }
    onApplied();
    setMessage(
      res.applied === "published"
        ? `Published ${res.lines} ${res.synced ? "synced" : "plain"} lines.`
        : `Sent ${res.lines} ${res.synced ? "synced" : "plain"} lines to admins for approval.`,
    );
    if (res.applied === "published") setTimeout(onClose, 700);
  };

  return (
    <Modal open={open} onClose={onClose} title="Find lyrics" width="560px">
      <div className="pop space-y-3">
        <p className="text-[11.5px] leading-relaxed text-muted">
          Searches <span className="text-bone">LRCLIB</span>, a free community lyrics database with synced (LRC) and plain lyrics. Admins publish directly; other
          contributions wait for admin approval.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="field">
            Song title
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Magnolia" />
          </label>
          <label className="field">
            Artist
            <input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Playboi Carti" />
          </label>
        </div>
        <button className="btn btn-primary btn-sm w-full" onClick={() => void search()} disabled={searching || (!title.trim() && !artist.trim())}>
          {searching ? <Spinner size={12} /> : <IconSearch size={12} />} {searching ? "Searching…" : "Search LRCLIB"}
        </button>
        {error ? <p className="rounded-[4px] border border-accent/30 bg-accent/8 px-3 py-2 text-[11.5px] text-accent-soft">{error}</p> : null}
        {message ? (
          <p className="fade flex items-center gap-1.5 rounded-[4px] border border-moss/30 bg-moss/10 px-3 py-2 text-[11.5px] text-moss">
            <IconCheck size={12} /> {message}
          </p>
        ) : null}
        {results ? (
          results.length ? (
            <div className="max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
              {results.map((result) => (
                <div key={result.id} className="row-hover flex items-center gap-3 rounded-[5px] border border-white/8 p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-bone">{result.title}</p>
                    <p className="truncate text-[10.5px] text-muted">
                      {result.artist}
                      {result.album ? ` · ${result.album}` : ""}
                      {result.duration ? ` · ${formatDuration(result.duration)}` : ""}
                    </p>
                    <div className="mt-1 flex gap-1">
                      {result.instrumental ? <span className="tag">Instrumental</span> : result.synced ? <span className="tag tag-moss">Synced</span> : <span className="tag">Plain</span>}
                    </div>
                  </div>
                  <button className="btn btn-sm" disabled={result.instrumental || applying === result.id} onClick={() => void use(result)}>
                    {applying === result.id ? <Spinner size={11} /> : null}
                    {result.instrumental ? "No lyrics" : "Use"}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11.5px] text-muted">No results on LRCLIB. Try a shorter title, or add lyrics by hand.</p>
          )
        ) : null}
      </div>
    </Modal>
  );
}

/* ----------------------------- submit lyrics ---------------------------- */

function SubmitLyricsModal({
  open,
  onClose,
  songId,
  hasLyrics,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  songId: number;
  hasLyrics: boolean;
  onSubmitted: () => void;
}) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setText("");
      setNote("");
      setError(null);
    }
  }, [open]);

  const submit = async () => {
    setSending(true);
    setError(null);
    const res = await apiSafe<{ synced: boolean; lines: number; message: string }>(`/api/lyrics/${songId}`, {
      method: "POST",
      json: { text, note, source: "Community" },
    });
    setSending(false);
    if (!res) {
      setError("Could not send the lyrics. Check the text and try again.");
      return;
    }
    onSubmitted();
  };

  return (
    <Modal open={open} onClose={onClose} title={hasLyrics ? "Submit synced lyrics" : "Add community lyrics"} width="620px">
      <div className="pop space-y-3">
        <p className="text-[11.5px] leading-relaxed text-muted">
          Paste plain lyrics or LRC with timestamps. Word-level timing is supported with enhanced LRC:{" "}
          <code className="rounded bg-white/5 px-1 text-[10.5px] text-bone">[00:12.34] &lt;00:12.34&gt;word &lt;00:12.80&gt;next</code>. Load a file or type
          below. An admin or moderator reviews every submission before it is published.
        </p>
        <label className="btn btn-sm cursor-pointer">
          <IconUpload size={12} /> Load .lrc / .txt file
          <input
            type="file"
            accept=".lrc,.txt,text/plain"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const content = await file.text();
              setText(content.slice(0, 40000));
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          rows={9}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"[00:12.34] Intro line\n[00:16.00] Next line"}
          className="font-mono !text-[11px]"
        />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the reviewer (optional)" maxLength={300} />
        {error ? <p className="text-[11.5px] text-accent-soft">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-sm" disabled={sending || text.trim().length < 5} onClick={() => void submit()}>
            {sending ? <Spinner size={12} /> : <IconLyrics size={12} />} Submit for approval
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------- AI sync -------------------------------- */

function AutoSyncModal({
  open,
  onClose,
  songId,
  hasLyrics,
  onDone,
  onFindLyrics,
}: {
  open: boolean;
  onClose: () => void;
  songId: number;
  hasLyrics: boolean;
  onDone: () => void;
  onFindLyrics?: () => void;
}) {
  const [engine, setEngine] = useState<{ reachable: boolean; url: string; gpu?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [job, setJob] = useState<SyncJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      setJob(null);
      setError(null);
      return;
    }
    setChecking(true);
    setError(null);
    setJob(null);
    void apiSafe<{ engine: { reachable: boolean; url: string; gpu?: string } }>("/api/lyrics/sync").then((res) => {
      setChecking(false);
      setEngine(res?.engine ?? { reachable: false, url: "http://127.0.0.1:8000" });
    });
    return stopPolling;
  }, [open]);

  const start = async () => {
    setError(null);
    const res = await apiSafe<{ jobId: string }>("/api/lyrics/sync", { method: "POST", json: { songId } });
    if (!res) {
      setError("Could not start Lumina Sync. Make sure the local app is running.");
      return;
    }
    stopPolling();
    pollRef.current = window.setInterval(async () => {
      const poll = await apiSafe<{ job: SyncJob }>(`/api/lyrics/sync/${res.jobId}`);
      if (!poll?.job) return;
      setJob(poll.job);
      if (poll.job.status === "done") {
        stopPolling();
        onDone();
      } else if (poll.job.status === "error") {
        stopPolling();
        setError(poll.job.error || "Sync failed.");
      }
    }, 1200);
  };

  return (
    <Modal open={open} onClose={onClose} title="AI lyrics sync · Lumina Sync" width="520px">
      <div className="pop space-y-4">
        <p className="text-[11.5px] leading-relaxed text-muted">
          Uses your local <span className="text-bone">Lumina Sync</span> app (E:\LyricsSync) to align the lyrics above to the audio word by word (Whisper +
          wav2vec2 forced alignment). Audio and lyrics stay on this PC.
        </p>

        {checking ? (
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <Spinner size={13} /> Looking for Lumina Sync…
          </div>
        ) : engine?.reachable ? (
          <div className="flex items-center gap-2 rounded-[5px] border border-moss/30 bg-moss/10 px-3 py-2 text-[11.5px] text-moss">
            <span className="h-2 w-2 animate-pulse rounded-full bg-moss" /> Connected to {engine.url}
            {engine.gpu ? <span className="text-muted">· {engine.gpu}</span> : null}
          </div>
        ) : (
          <div className="rounded-[5px] border border-accent/30 bg-accent/8 p-3 text-[11.5px] leading-relaxed text-accent-soft">
            <p>
              Lumina Sync is not running at {engine?.url ?? "http://127.0.0.1:8000"}. Start it from the Start Menu (or run{" "}
              <code className="rounded bg-black/30 px-1">start.bat</code> in E:\LyricsSync), keep its window open, then press Check again.
            </p>
            {onFindLyrics ? (
              <button
                className="btn btn-sm mt-2"
                onClick={() => {
                  onClose();
                  onFindLyrics();
                }}
              >
                Find synced lyrics online instead (LRCLIB)
              </button>
            ) : null}
          </div>
        )}

        {!hasLyrics ? (
          <p className="text-[11.5px] text-muted">Add lyrics first (Find lyrics or Add lyrics). AI sync needs lyrics text to align.</p>
        ) : null}

        {job ? (
          <div className="rounded-[6px] border border-white/10 p-3">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-bone capitalize">{job.stage.replace(/_/g, " ")}</span>
              <span className="text-muted num">{Math.round(job.progress)}%</span>
            </div>
            <div className="mt-2 h-[4px] overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, job.progress)}%` }} />
            </div>
            <p className="mt-2 text-[11px] text-muted">{job.message}</p>
            {job.status === "done" ? (
              <p className="fade mt-2 flex items-center gap-1.5 text-[11.5px] text-moss">
                <IconCheck size={12} /> {job.message} ({job.lines} lines)
              </p>
            ) : null}
          </div>
        ) : null}

        {error ? <p className="rounded-[4px] border border-accent/30 bg-accent/8 px-3 py-2 text-[11.5px] text-accent-soft">{error}</p> : null}

        <div className="flex items-center justify-end gap-2">
          <button className="btn btn-sm" onClick={() => { setChecking(true); void apiSafe<{ engine: { reachable: boolean; url: string; gpu?: string } }>("/api/lyrics/sync").then((res) => { setChecking(false); setEngine(res?.engine ?? { reachable: false, url: "http://127.0.0.1:8000" }); }); }}>
            Check again
          </button>
          <button className="btn btn-primary btn-sm" disabled={!engine?.reachable || !hasLyrics || job?.status === "running"} onClick={() => void start()}>
            <IconSpark size={12} /> {job?.status === "running" ? "Syncing…" : "Start AI sync"}
          </button>
        </div>
        <p className="text-[10px] leading-relaxed text-faint">
          First run downloads the AI models (about 2 GB) into Lumina Sync. A song takes roughly 10–40 seconds on a GPU and a few minutes on CPU. Results from
          staff publish immediately; other users' results go to admins for approval.
        </p>
      </div>
    </Modal>
  );
}
