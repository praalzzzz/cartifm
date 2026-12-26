import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import {
  closeRoom,
  getRoom,
  removeParticipant,
  saveState,
  touchParticipant,
  type JamState,
} from "@/lib/server/jam";
import { getTrackById } from "@/lib/server/songs";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handler(async () => {
    const room = getRoom((await params).code);
    if (!room || room.closed_at) return fail(404, "This Jam has ended.");
    const track = room.state.trackId ? getTrackById(room.state.trackId) : null;
    const queue = room.state.queue
      .map((item) => {
        const song = getTrackById(item.songId);
        return song ? { ...item, track: song } : null;
      })
      .filter(Boolean);
    return ok({ room: { ...room, track, queue } });
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handler(async () => {
    const code = (await params).code;
    const room = getRoom(code);
    if (!room || room.closed_at) return fail(404, "This Jam has ended.");
    const user = await getSessionUser();
    const data = await body(request);
    const action = str(data.action, 30);
    const participantId = str(data.participantId, 64) || "anon";
    const name = str(data.name, 40) || user?.username || "Guest";
    const isHost = (user?.id != null && room.host_id === user.id) || data.hostToken === room.id;
    const settings = room.settings;
    const state = { ...room.state } as JamState;

    touchParticipant(code, participantId, name, isHost ? "host" : "guest");

    const bump = () => {
      state.updatedAt = Date.now();
      state.version = (state.version ?? 1) + 1;
    };

    if (action === "join" || action === "ping") {
      return ok({ ok: true, state, participants: getRoom(code)?.participants ?? [] });
    }

    if (action === "state") {
      if (!isHost && !settings.allowGuestControl) return fail(403, "Only the host can control playback.");
      state.playing = Boolean(data.playing);
      state.trackId = Number(data.trackId) || state.trackId;
      state.positionMs = Number(data.positionMs) || 0;
      bump();
      saveState(code, state);
      return ok({ ok: true });
    }

    if (action === "queue.add") {
      if (!isHost && !settings.allowGuestAdd) return fail(403, "The host closed the queue for guests.");
      const songId = Number(data.songId);
      if (!songId || !getTrackById(songId)) return fail(400, "That song does not exist.");
      state.queue.push({ songId, votes: 0, addedBy: name });
      if (!state.trackId) {
        state.trackId = songId;
        state.positionMs = 0;
        state.playing = false;
      }
      bump();
      saveState(code, state);
      return ok({ ok: true });
    }

    if (action === "queue.remove") {
      const index = Number(data.index);
      if (!isHost && !settings.allowGuestControl) return fail(403, "Only the host can edit the queue.");
      state.queue.splice(index, 1);
      bump();
      saveState(code, state);
      return ok({ ok: true });
    }

    if (action === "vote" || action === "skip") {
      const index = Number(data.index);
      const entry = state.queue[index];
      if (!entry) return fail(404, "That queue item is gone.");
      entry.votes += Number(data.direction) === -1 ? -1 : 1;
      bump();
      saveState(code, state);
      return ok({ ok: true });
    }

    if (action === "skip-current") {
      if (!isHost && !settings.allowGuestSkip) return fail(403, "Only the host can skip.");
      const nextItem = state.queue.find((item) => item.songId !== state.trackId);
      state.queue = state.queue.filter((item) => item.songId !== state.trackId);
      state.trackId = nextItem?.songId ?? null;
      state.positionMs = 0;
      state.playing = Boolean(nextItem);
      bump();
      saveState(code, state);
      return ok({ ok: true });
    }

    if (action === "transfer-host") {
      if (!isHost && user?.role !== "owner" && user?.role !== "admin") return fail(403, "Only the host can transfer host.");
      const targetId = Number(data.userId);
      if (!targetId) return fail(400, "Pick a participant account.");
      const target = get<{ id: number; username: string }>("SELECT id, username FROM users WHERE id = ?", [targetId]);
      if (!target) return fail(404, "That user does not exist.");
      run("UPDATE jam_rooms SET host_id = ? WHERE code = ?", [target.id, code.toUpperCase()]);
      return ok({ ok: true });
    }

    if (action === "settings") {
      if (!isHost) return fail(403, "Only the host can change settings.");
      const next = {
        ...settings,
        allowGuestAdd: data.allowGuestAdd === undefined ? settings.allowGuestAdd : Boolean(data.allowGuestAdd),
        allowGuestSkip: data.allowGuestSkip === undefined ? settings.allowGuestSkip : Boolean(data.allowGuestSkip),
        allowGuestControl: data.allowGuestControl === undefined ? settings.allowGuestControl : Boolean(data.allowGuestControl),
        isPublic: data.isPublic === undefined ? settings.isPublic : Boolean(data.isPublic),
        maxParticipants: data.maxParticipants === undefined ? settings.maxParticipants : Math.min(Math.max(Number(data.maxParticipants) || 12, 2), 40),
      };
      run("UPDATE jam_rooms SET settings = ?, is_public = ? WHERE code = ?", [JSON.stringify(next), next.isPublic ? 1 : 0, code.toUpperCase()]);
      return ok({ ok: true, settings: next });
    }

    if (action === "leave") {
      removeParticipant(code, participantId);
      return ok({ ok: true });
    }

    return fail(400, "Unknown jam action.");
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handler(async () => {
    const code = (await params).code;
    const room = getRoom(code);
    if (!room) return fail(404, "This Jam has ended.");
    const user = await getSessionUser();
    if (room.host_id && room.host_id !== user?.id && user?.role !== "owner" && user?.role !== "admin") {
      return fail(403, "Only the host can close this Jam.");
    }
    closeRoom(code);
    return ok({ ok: true });
  });
}

import { get, run } from "@/lib/server/db";
