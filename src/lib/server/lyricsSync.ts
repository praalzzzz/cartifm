import { hasPermission } from "@/lib/rbac";
import { getPlayable } from "./songs";
import { getLyricsFor, linesToPlain, submitLyrics, upsertLyrics, type LyricLine } from "./lyrics";
import { fetchTrackAudio } from "./download";
import type { SessionUser } from "./auth";

/**
 * Bridge to the local Lumina Sync app (E:\\LyricsSync, FastAPI on port 8000).
 * The server fetches the song audio and lyrics, uploads them to the local app,
 * starts an AI word-alignment job, polls it, and stores the result as lyrics
 * (published for staff, pending admin approval for everyone else).
 */

export interface SyncJob {
  id: string;
  songId: number;
  status: "running" | "done" | "error";
  stage: string;
  message: string;
  progress: number;
  error?: string;
  synced?: boolean;
  applied?: "published" | "pending";
  lines?: number;
  createdAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __cartiSyncJobs: Map<string, SyncJob> | undefined;
}

function jobs(): Map<string, SyncJob> {
  if (!globalThis.__cartiSyncJobs) globalThis.__cartiSyncJobs = new Map();
  return globalThis.__cartiSyncJobs;
}

export function lyricsSyncBase(): string {
  return (process.env.LYRICSYNC_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

export async function lyricsSyncStatus(): Promise<{ reachable: boolean; url: string; gpu?: string; ffmpeg?: boolean; version?: string }> {
  const url = lyricsSyncBase();
  try {
    const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return { reachable: false, url };
    const data = (await res.json()) as { gpu?: { device?: string; name?: string; cuda?: boolean }; ffmpeg?: boolean; version?: string };
    const gpu = data.gpu?.device ?? data.gpu?.name ?? (data.gpu?.cuda ? "CUDA GPU" : "CPU");
    return { reachable: true, url, gpu, ffmpeg: data.ffmpeg, version: data.version };
  } catch {
    return { reachable: false, url };
  }
}

export function getSyncJob(id: string): SyncJob | null {
  return jobs().get(id) ?? null;
}

function updateJob(id: string, patch: Partial<SyncJob>) {
  const job = jobs().get(id);
  if (job) Object.assign(job, patch);
}

export function startAutoSync(songId: number, user: SessionUser): SyncJob {
  const id = `ls_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const job: SyncJob = {
    id,
    songId,
    status: "running",
    stage: "starting",
    message: "Contacting Lumina Sync…",
    progress: 2,
    createdAt: Date.now(),
  };
  jobs().set(id, job);
  // Drop old finished jobs so the map stays small.
  if (jobs().size > 40) {
    const finished = [...jobs().values()].filter((j) => j.status !== "running").sort((a, b) => a.createdAt - b.createdAt);
    for (const old of finished.slice(0, jobs().size - 40)) jobs().delete(old.id);
  }
  void runAutoSync(job, user).catch((error: unknown) => {
    updateJob(id, { status: "error", stage: "error", error: error instanceof Error ? error.message : String(error), message: error instanceof Error ? error.message : "Sync failed." });
  });
  return job;
}

async function runAutoSync(job: SyncJob, user: SessionUser): Promise<void> {
  const base = lyricsSyncBase();
  const playable = getPlayable(job.songId);
  if (!playable) throw new Error("Track not found.");
  const lyrics = getLyricsFor(job.songId);
  if (!lyrics || !lyrics.lines.length) throw new Error("Add plain lyrics first. Lumina Sync aligns existing lyrics to the audio; it does not invent them.");
  if (!playable.sources.length) throw new Error("This recording has no streamable audio.");

  updateJob(job.id, { stage: "audio", message: "Downloading audio for the local engine…", progress: 6 });
  const audio = await fetchTrackAudio(playable);
  if (!audio) throw new Error("Could not fetch the audio from the source.");

  updateJob(job.id, { stage: "project", message: "Creating Lumina Sync project…", progress: 12 });
  const plain = linesToPlain(lyrics.lines);
  const projectRes = await fetch(`${base}/api/projects`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: `${playable.title} - ${playable.eraName}`, title: playable.title, artist: playable.artist || "Playboi Carti", lyrics: plain }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!projectRes.ok) throw new Error(`Lumina Sync is not reachable at ${base}. Start the Lumina Sync app first.`);
  const project = (await projectRes.json()) as { id: string };

  updateJob(job.id, { stage: "upload", message: "Uploading audio to Lumina Sync…", progress: 16 });
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio.data)], { type: audio.contentType || "audio/mpeg" }), `audio.${audio.ext}`);
  const uploadRes = await fetch(`${base}/api/projects/${project.id}/audio`, { method: "POST", body: form, signal: AbortSignal.timeout(120_000) });
  if (!uploadRes.ok) {
    const detail = (await uploadRes.json().catch(() => ({}))) as { detail?: string };
    throw new Error(detail.detail || "Lumina Sync rejected the audio file.");
  }

  updateJob(job.id, { stage: "syncing", message: "AI sync started. This can take a few minutes.", progress: 20 });
  const syncRes = await fetch(`${base}/api/projects/${project.id}/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(20_000),
  });
  if (!syncRes.ok) {
    const detail = (await syncRes.json().catch(() => ({}))) as { detail?: string };
    throw new Error(detail.detail || "Lumina Sync could not start the sync.");
  }
  const { job_id: remoteJobId } = (await syncRes.json()) as { job_id: string };

  const deadline = Date.now() + 20 * 60_000;
  let remoteStatus = "queued";
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const poll = await fetch(`${base}/api/jobs/${remoteJobId}`, { signal: AbortSignal.timeout(10_000) });
    if (!poll.ok) continue;
    const remote = (await poll.json()) as { status: string; stage?: string; message?: string; progress?: number; error?: string };
    remoteStatus = remote.status;
    updateJob(job.id, {
      stage: remote.stage || "syncing",
      message: remote.message || "Aligning lyrics…",
      progress: 20 + Math.min(70, Math.max(0, Number(remote.progress ?? 0)) * 0.7),
    });
    if (remote.status === "done" || remote.status === "complete" || remote.status === "completed" || remote.status === "error" || remote.status === "cancelled" || remote.status === "failed") {
      if (remote.status !== "done" && remote.status !== "complete" && remote.status !== "completed") {
        throw new Error(remote.error || `Lumina Sync job ended with status: ${remote.status}`);
      }
      break;
    }
  }
  if (!["done", "complete", "completed"].includes(remoteStatus)) throw new Error("Lumina Sync did not finish in time.");

  updateJob(job.id, { stage: "saving", message: "Reading the AI result…", progress: 94 });
  const projRes = await fetch(`${base}/api/projects/${project.id}`, { signal: AbortSignal.timeout(15_000) });
  const proj = (await projRes.json()) as {
    result?: { lines?: { start: number; end?: number; text: string; words?: { start: number; end?: number; text: string }[] }[] };
  };
  const resultLines = proj.result?.lines ?? [];
  const lines: LyricLine[] = resultLines
    .filter((line) => typeof line.text === "string" && line.text.trim())
    .map((line) => ({
      t: Number.isFinite(line.start) ? Math.round(line.start * 1000) / 1000 : null,
      e: Number.isFinite(line.end) ? Math.round((line.end as number) * 1000) / 1000 : null,
      text: line.text.trim(),
      words: (line.words ?? [])
        .filter((word) => typeof word.text === "string" && word.text.trim() && Number.isFinite(word.start))
        .map((word) => ({
          t: Math.round(word.start * 1000) / 1000,
          e: Number.isFinite(word.end) ? Math.round((word.end as number) * 1000) / 1000 : undefined,
          text: word.text,
        })),
    }));
  if (!lines.length) throw new Error("Lumina Sync finished but returned no lyric lines.");

  const canPublish = hasPermission(user.role, user.permissions_extra, "lyrics.manage");
  if (canPublish) {
    upsertLyrics({ songId: job.songId, lines, synced: lines.some((l) => l.t != null), source: "Lumina Sync (AI)", status: "published", updatedBy: user.id });
  } else {
    submitLyrics(job.songId, user.id, lines, `AI-synced with Lumina Sync (${lines.length} lines)`, "Lumina Sync (AI)");
  }

  // Keep the local app tidy: remove the temporary project.
  void fetch(`${base}/api/projects/${project.id}`, { method: "DELETE" }).catch(() => undefined);

  updateJob(job.id, {
    status: "done",
    stage: "complete",
    message: canPublish ? "Synced lyrics published." : "Synced lyrics sent to admins for approval.",
    progress: 100,
    synced: true,
    applied: canPublish ? "published" : "pending",
    lines: lines.length,
  });
}
