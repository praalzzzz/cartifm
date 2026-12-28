import fs from "node:fs";
import path from "node:path";
import type { PlayableTrack } from "@/lib/types";

/**
 * Download helpers.
 *
 * Audio stays on the external source. For a download the server fetches the
 * file once, writes real ID3 tags (title, artist, album, track number, cover
 * art) into MP3 files, and can pack tracks and lyrics into a ZIP archive.
 * Nothing is written to disk on the server.
 */

/* ------------------------------- CRC32 ---------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/* ------------------------------- ID3 ------------------------------------ */

export interface Id3Meta {
  title: string;
  artist: string;
  album: string;
  track?: number;
  year?: string;
  cover?: { mime: string; data: Buffer } | null;
}

function synchsafe(size: number): Buffer {
  return Buffer.from([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);
}

function textFrame(id: string, value: string): Buffer {
  if (!value) return Buffer.alloc(0);
  // ID3v2.4, text encoding 3 = UTF-8.
  const text = Buffer.from(value, "utf8");
  const body = Buffer.concat([Buffer.from([3]), text]);
  return Buffer.concat([Buffer.from(id, "ascii"), Buffer.from([body.length >> 24, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff, 0, 0]), body]);
}

function pictureFrame(cover: { mime: string; data: Buffer }): Buffer {
  const mime = Buffer.from(cover.mime, "ascii");
  // encoding 3, MIME + 0, picture type 3 (front cover), empty description + 0, then image bytes.
  const body = Buffer.concat([Buffer.from([3]), mime, Buffer.from([0, 3]), Buffer.from([0]), cover.data]);
  const size = Buffer.from([(body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff]);
  return Buffer.concat([Buffer.from("APIC", "ascii"), size, Buffer.from([0, 0]), body]);
}

function stripExistingId3(buf: Buffer): Buffer {
  if (buf.length < 10 || buf.toString("ascii", 0, 3) !== "ID3") return buf;
  const flags = buf[5];
  const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
  const total = 10 + size + (flags & 0x10 ? 10 : 0);
  return total < buf.length ? buf.subarray(total) : buf;
}

function audioKind(buf: Buffer): "mp3" | "other" {
  if (buf.length < 12) return "mp3";
  if (buf.toString("ascii", 0, 4) === "fLaC") return "other";
  if (buf.toString("ascii", 0, 4) === "RIFF") return "other";
  if (buf.toString("ascii", 4, 8) === "ftyp") return "other";
  if (buf.toString("ascii", 0, 4) === "OggS") return "other";
  return "mp3";
}

function riffInfoSub(id: string, value: string): Buffer {
  const text = Buffer.from(value, "utf8");
  const pad = text.length % 2;
  const out = Buffer.alloc(8 + text.length + pad);
  out.write(id, 0, "ascii");
  out.writeUInt32LE(text.length, 4);
  text.copy(out, 8);
  return out;
}

/** Writes a RIFF LIST/INFO metadata chunk into WAV files (title, artist, album, track). */
function tagWav(audio: Buffer, meta: Id3Meta): Buffer {
  if (audio.length < 44 || audio.toString("ascii", 0, 4) !== "RIFF" || audio.toString("ascii", 8, 12) !== "WAVE") return audio;
  let offset = 12;
  let dataAt = -1;
  let infoStart = -1;
  let infoEnd = -1;
  while (offset + 8 <= audio.length) {
    const id = audio.toString("ascii", offset, offset + 4);
    const size = audio.readUInt32LE(offset + 4);
    const end = offset + 8 + size + (size % 2);
    if (id === "data") {
      dataAt = offset;
      break;
    }
    if (id === "LIST" && audio.toString("ascii", offset + 8, offset + 12) === "INFO") {
      infoStart = offset;
      infoEnd = Math.min(audio.length, end);
    }
    offset = end;
  }
  if (dataAt < 0) return audio;
  const parts = [
    riffInfoSub("INAM", meta.title),
    riffInfoSub("IART", meta.artist),
    riffInfoSub("IPRD", meta.album),
    meta.track ? riffInfoSub("ITRK", String(meta.track)) : null,
    meta.year ? riffInfoSub("ICRD", meta.year) : null,
  ].filter(Boolean) as Buffer[];
  const body = Buffer.concat([Buffer.from("INFO", "ascii"), ...parts]);
  const chunk = Buffer.alloc(8 + body.length + (body.length % 2));
  chunk.write("LIST", 0, "ascii");
  chunk.writeUInt32LE(body.length, 4);
  body.copy(chunk, 8);

  let out: Buffer;
  if (infoStart >= 0 && infoEnd > infoStart) {
    out = Buffer.concat([audio.subarray(0, infoStart), chunk, audio.subarray(infoEnd)]);
  } else {
    out = Buffer.concat([audio.subarray(0, dataAt), chunk, audio.subarray(dataAt)]);
  }
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

export function addId3Tag(audio: Buffer, meta: Id3Meta): Buffer {
  if (audioKind(audio) === "other") return tagWav(audio, meta);
  const frames: Buffer[] = [
    textFrame("TIT2", meta.title),
    textFrame("TPE1", meta.artist),
    textFrame("TPE2", meta.artist),
    textFrame("TALB", meta.album),
    textFrame("TCON", "Hip-Hop"),
    meta.track ? textFrame("TRCK", String(meta.track)) : Buffer.alloc(0),
    meta.year ? textFrame("TDRC", meta.year) : Buffer.alloc(0),
    meta.cover ? pictureFrame(meta.cover) : Buffer.alloc(0),
  ].filter(Boolean);
  const body = Buffer.concat(frames);
  const header = Buffer.concat([Buffer.from("ID3", "ascii"), Buffer.from([4, 0, 0]), synchsafe(body.length)]);
  return Buffer.concat([header, body, stripExistingId3(audio)]);
}

/* ------------------------------- source fetch ---------------------------- */

export interface FetchedAudio {
  data: Buffer;
  contentType: string;
  ext: string;
}

const ALLOWED_SOURCE = /^https:\/\/(api\.pillows\.su|[a-z0-9.-]+)\//i;

export function extensionFor(contentType: string, url: string): string {
  const type = contentType.toLowerCase();
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3";
  if (type.includes("mp4") || type.includes("m4a") || type.includes("aac")) return "m4a";
  if (type.includes("flac")) return "flac";
  if (type.includes("wav")) return "wav";
  if (type.includes("ogg")) return "ogg";
  if (type.includes("opus")) return "opus";
  const match = url.split("?")[0].match(/\.(mp3|m4a|wav|flac|ogg|opus|aiff?)$/i);
  return match ? match[1].toLowerCase() : "mp3";
}

export function mimeFor(ext: string): string {
  switch (ext.toLowerCase()) {
    case "mp3":
      return "audio/mpeg";
    case "m4a":
      return "audio/mp4";
    case "flac":
      return "audio/flac";
    case "wav":
      return "audio/wav";
    case "ogg":
      return "audio/ogg";
    case "opus":
      return "audio/opus";
    case "aif":
    case "aiff":
      return "audio/aiff";
    default:
      return "application/octet-stream";
  }
}

export async function fetchTrackAudio(playable: PlayableTrack): Promise<FetchedAudio | null> {
  for (const source of playable.sources) {
    if (!ALLOWED_SOURCE.test(source.url)) continue;
    try {
      const res = await fetch(source.url, { headers: { "user-agent": "CartiFM/1.0" }, signal: AbortSignal.timeout(90_000) });
      if (!res.ok) continue;
      const contentType = res.headers.get("content-type") ?? "audio/mpeg";
      if (contentType.startsWith("text/html") || contentType.includes("json")) continue;
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length < 1024) continue;
      return { data, contentType, ext: extensionFor(contentType, source.url) };
    } catch {
      /* try the next source */
    }
  }
  return null;
}

/**
 * Reads a cover so it can be embedded in tags and ZIP archives. Serverless
 * functions do not ship the public folder, so a missing local file is fetched
 * from the website itself.
 */
export async function readCover(
  webPath: string | null | undefined,
  baseUrl?: string,
): Promise<{ mime: string; data: Buffer } | null> {
  if (!webPath) return null;
  if (/^data:image\//i.test(webPath)) {
    const match = webPath.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (!match) return null;
    try {
      const data = Buffer.from(match[2], "base64");
      if (data.length > 1_500_000) return null;
      return { mime: match[1].toLowerCase(), data };
    } catch {
      return null;
    }
  }
  if (!/^(\/|https?:\/\/)/i.test(webPath)) return null;
  const mimeOf = (type: string, target: string) =>
    /png/i.test(type) || /\.png$/i.test(target) ? "image/png" : /webp/i.test(type) || /\.webp$/i.test(target) ? "image/webp" : "image/jpeg";
  try {
    const file = path.join(process.cwd(), "public", webPath.replace(/^\/+/, "").split("?")[0]);
    if (webPath.startsWith("/") && fs.existsSync(file)) {
      const data = fs.readFileSync(file);
      if (data.length > 1_500_000) return null;
      return { mime: mimeOf("", file), data };
    }
  } catch {
    /* not on disk in this deployment */
  }
  try {
    const url = /^https?:\/\//i.test(webPath)
      ? webPath
      : `${(baseUrl || process.env.NEXT_PUBLIC_APP_URL || "https://cartifm.vercel.app").replace(/\/+$/, "")}${webPath}`;
    const res = await fetch(url, { headers: { "user-agent": "CartiFM/1.0" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (!data.length || data.length > 1_500_000) return null;
    return { mime: mimeOf(res.headers.get("content-type") ?? "", url), data };
  } catch {
    return null;
  }
}

export function safeFilename(value: string): string {
  return value
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim()
    .slice(0, 120) || "track";
}

/* ------------------------------- ZIP (store) --------------------------- */

function dosDateTime(date: Date): { time: number; date: number } {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, date: day };
}

export interface ZipEntry {
  name: string;
  data: Buffer;
}

/**
 * Streaming ZIP writer using the "store" method (no compression). Entries are
 * produced one at a time by the caller, so an era archive never has to sit in
 * memory all at once.
 */
export async function* zipEntries(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Buffer> {
  const central: Buffer[] = [];
  let offset = 0;
  const { time, date } = dosDateTime(new Date());

  for await (const entry of entries) {
    const name = Buffer.from(entry.name.replace(/\\/g, "/"), "utf8");
    const data = entry.data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(0, 8); // method: store
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    yield Buffer.concat([local, name, data]);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30); // extra
    cd.writeUInt16LE(0, 32); // comment
    cd.writeUInt16LE(0, 34); // disk
    cd.writeUInt16LE(0, 36); // internal attrs
    cd.writeUInt32LE(0, 38); // external attrs
    cd.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([cd, name]));
    offset += local.length + name.length + data.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  yield centralBuf;
  yield end;
}

export function zipResponse(entries: AsyncIterable<ZipEntry>, filename: string): Response {
  const iterator = zipEntries(entries);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) controller.close();
      else controller.enqueue(new Uint8Array(next.value));
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${safeFilename(filename)}"`,
      "cache-control": "no-store",
    },
  });
}
