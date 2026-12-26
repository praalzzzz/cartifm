import crypto from "node:crypto";
import { all, get, run } from "./db";

export interface JamState {
  playing: boolean;
  trackId: number | null;
  positionMs: number;
  updatedAt: number;
  queue: { songId: number; votes: number; addedBy: string }[];
  version: number;
  skipVotes: string[];
}

export interface JamSettings {
  allowGuestAdd: boolean;
  allowGuestSkip: boolean;
  allowGuestControl: boolean;
  isPublic: boolean;
  maxParticipants: number;
}

export const DEFAULT_SETTINGS: JamSettings = {
  allowGuestAdd: true,
  allowGuestSkip: false,
  allowGuestControl: false,
  isPublic: false,
  maxParticipants: 12,
};

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return code;
}

export function createRoom(input: {
  hostId: number | null;
  hostName: string;
  name: string;
  settings?: Partial<JamSettings>;
  state?: Partial<JamState>;
}) {
  let code = makeCode();
  while (get("SELECT 1 FROM jam_rooms WHERE code = ?", [code])) code = makeCode();
  const id = crypto.randomUUID();
  const settings: JamSettings = { ...DEFAULT_SETTINGS, ...(input.settings ?? {}) };
  const state: JamState = {
    playing: false,
    trackId: null,
    positionMs: 0,
    updatedAt: Date.now(),
    queue: [],
    version: 1,
    skipVotes: [],
    ...(input.state ?? {}),
  };
  run(
    "INSERT INTO jam_rooms (id, code, host_id, host_name, name, settings, state, is_public) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, code, input.hostId, input.hostName, input.name, JSON.stringify(settings), JSON.stringify(state), settings.isPublic ? 1 : 0],
  );
  return { id, code, settings, state };
}

export function getRoom(code: string) {
  const row = get<{
    id: string;
    code: string;
    host_id: number | null;
    host_name: string;
    name: string;
    settings: string;
    state: string;
    is_public: number;
    created_at: string;
    closed_at: string | null;
  }>("SELECT * FROM jam_rooms WHERE code = ?", [code.toUpperCase()]);
  if (!row) return null;
  let settings: JamSettings = DEFAULT_SETTINGS;
  let state: JamState = { playing: false, trackId: null, positionMs: 0, updatedAt: Date.now(), queue: [], version: 1, skipVotes: [] };
  try {
    settings = { ...DEFAULT_SETTINGS, ...JSON.parse(row.settings) };
    state = { ...state, ...JSON.parse(row.state) };
  } catch {
    /* corrupt room state */
  }
  const participants = all<{ participant_id: string; name: string; role: string; last_seen: string }>(
    `SELECT participant_id, name, role, last_seen FROM jam_participants
      WHERE room_code = ? AND last_seen > datetime('now', '-45 seconds') ORDER BY last_seen DESC`,
    [row.code],
  );
  return { ...row, settings, state, participants };
}

export function saveState(code: string, state: JamState, settings?: JamSettings) {
  const room = get("SELECT id FROM jam_rooms WHERE code = ?", [code.toUpperCase()]);
  if (!room) return false;
  run("UPDATE jam_rooms SET state = ?, settings = COALESCE(?, settings) WHERE code = ?", [
    JSON.stringify(state),
    settings ? JSON.stringify(settings) : null,
    code.toUpperCase(),
  ]);
  return true;
}

export function touchParticipant(code: string, participantId: string, name: string, role = "guest") {
  run(
    `INSERT INTO jam_participants (room_code, participant_id, name, role, last_seen) VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(room_code, participant_id) DO UPDATE SET last_seen = datetime('now'), name = excluded.name`,
    [code.toUpperCase(), participantId, name.slice(0, 40), role],
  );
}

export function removeParticipant(code: string, participantId: string) {
  run("DELETE FROM jam_participants WHERE room_code = ? AND participant_id = ?", [code.toUpperCase(), participantId]);
}

export function closeRoom(code: string) {
  run("DELETE FROM jam_participants WHERE room_code = ?", [code.toUpperCase()]);
  run("UPDATE jam_rooms SET closed_at = datetime('now') WHERE code = ?", [code.toUpperCase()]);
}
