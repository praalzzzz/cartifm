"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { api, apiSafe } from "@/lib/client/api";
import { useFetch } from "@/lib/client/hooks";
import { Modal, Skeleton, Tabs, Tag, formatDuration } from "@/components/ui/primitives";
import { IconCheck, IconEdit, IconTrash, IconUpload, IconClose } from "@/components/ui/icons";
import type { Announcement, Track } from "@/lib/types";
import { ROLES } from "@/lib/rbac";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "catalog", label: "Catalog" },
  { key: "trackers", label: "Trackers" },
  { key: "eras", label: "Eras" },
  { key: "announcements", label: "Announcements" },
  { key: "users", label: "Users" },
  { key: "lyrics", label: "Lyrics" },
  { key: "reports", label: "Reports" },
  { key: "flags", label: "Flags" },
  { key: "audit", label: "Audit" },
];

const can = (role: string | undefined, permission: string) => {
  if (!role) return false;
  const map: Record<string, string[]> = {
    owner: ["all"],
    admin: ["catalog", "trackers", "eras", "announcements", "users", "lyrics", "reports", "audit", "flags"],
    moderator: ["users", "reports", "lyrics", "announcements"],
    announcer: ["announcements"],
  };
  const list = map[role] ?? [];
  return list.includes("all") || list.some((entry) => permission.startsWith(entry));
};

export default function AdminPage() {
  const { me, loading } = useAuth();
  const [tab, setTab] = useState("overview");

  if (loading) return <div className="p-8"><Skeleton className="h-8 w-40" /></div>;
  if (!me || !can(me.role, "overview")) {
    return (
      <div className="px-4 py-16 md:px-8">
        <p className="text-[14px] text-bone">This area needs a staff role.</p>
        <p className="mt-1 text-[12px] text-muted">Ask the owner for an admin, moderator or announcer role.</p>
        <Link href="/" className="btn btn-sm mt-4">
          Back home
        </Link>
      </div>
    );
  }

  const visibleTabs = TABS.filter((entry) => entry.key === "overview" || can(me.role, entry.key));

  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Staff</p>
          <h1 className="display mt-2 text-[40px] leading-none text-bone">Admin</h1>
          <p className="mt-1.5 text-[11.5px] text-muted">
            Signed in as {me.username} · role {me.role}. Every change here is checked on the server and written to the audit log.
          </p>
        </div>
      </div>

      <div className="mt-5 max-w-[1400px]">
        <Tabs tabs={visibleTabs} value={tab} onChange={setTab} />
      </div>

      <div className="mt-6 max-w-[1400px]">
        {tab === "overview" ? <Overview /> : null}
        {tab === "catalog" ? <Catalog /> : null}
        {tab === "trackers" ? <Trackers /> : null}
        {tab === "eras" ? <Eras /> : null}
        {tab === "announcements" ? <AnnouncementsAdmin /> : null}
        {tab === "users" ? <Users /> : null}
        {tab === "lyrics" ? <Lyrics /> : null}
        {tab === "reports" ? <Reports /> : null}
        {tab === "flags" ? <Flags /> : null}
        {tab === "audit" ? <Audit /> : null}
      </div>
    </div>
  );
}

/* ------------------------------- overview -------------------------------- */

function Overview() {
  const { data, loading } = useFetch<{
    totals: Record<string, number>;
    audio: { status: string; n: number }[];
    sources: { tracker: string; n: number; ok: number }[];
    topSongs: { id: number; title: string; era: string; play_count: number }[];
    topEras: { name: string; plays: number }[];
    recentUsers: { id: number; username: string; role: string; created_at: string }[];
  }>("/api/admin/system?section=overview");

  if (loading || !data) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Object.entries(data.totals).map(([key, value]) => (
          <div key={key} className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
            <p className="eyebrow">{key}</p>
            <p className="mt-1 text-[24px] font-semibold text-bone num">{value.toLocaleString()}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
          <p className="eyebrow mb-2">Audio status</p>
          {data.audio.map((row) => (
            <div key={row.status} className="flex items-center justify-between border-b border-white/5 py-1 text-[11.5px] last:border-0">
              <span className="text-muted">{row.status}</span>
              <span className="text-bone num">{row.n}</span>
            </div>
          ))}
        </div>
        <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
          <p className="eyebrow mb-2">Sources</p>
          {data.sources.map((row) => (
            <div key={row.tracker} className="flex items-center justify-between border-b border-white/5 py-1 text-[11.5px] last:border-0">
              <span className="text-muted">{row.tracker}</span>
              <span className="text-bone num">
                {row.n} links · {row.ok} verified
              </span>
            </div>
          ))}
        </div>
        <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
          <p className="eyebrow mb-2">Most played</p>
          {data.topSongs.length ? (
            data.topSongs.map((song) => (
              <div key={song.id} className="flex items-center justify-between border-b border-white/5 py-1 text-[11.5px] last:border-0">
                <span className="truncate text-muted">
                  {song.title} <span className="text-faint">· {song.era}</span>
                </span>
                <span className="text-bone num">{song.play_count}</span>
              </div>
            ))
          ) : (
            <p className="text-[11.5px] text-muted">No plays yet.</p>
          )}
        </div>
        <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
          <p className="eyebrow mb-2">New users</p>
          {data.recentUsers.map((user) => (
            <div key={user.id} className="flex items-center justify-between border-b border-white/5 py-1 text-[11.5px] last:border-0">
              <span className="text-muted">{user.username}</span>
              <span className="text-faint">{new Date(user.created_at).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- catalog -------------------------------- */

function Catalog() {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [editing, setEditing] = useState<Track | null>(null);
  const [creating, setCreating] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const path = `/api/admin/catalog?q=${encodeURIComponent(query)}&page=${page}&limit=50${status ? `&audioStatus=${status}` : ""}${showAll ? "&allVersions=1" : ""}`;
  const { data, loading, reload } = useFetch<{ tracks: Track[]; total: number; pages: number; eras: { id: number; name: string }[] }>(path, [query, page, status, showAll]);

  const bulk = async (patch: Record<string, unknown>) => {
    if (!selected.length) {
      toast("Select songs first.", "info");
      return;
    }
    await api("/api/admin/catalog", { method: "PATCH", json: { ids: selected, patch } });
    toast(`Updated ${selected.length} songs.`, "success");
    setSelected([]);
    reload();
  };

  const bulkDelete = async () => {
    if (!selected.length) {
      toast("Select songs first.", "info");
      return;
    }
    if (!window.confirm(`Delete ${selected.length} song${selected.length === 1 ? "" : "s"} for good? Their sources, likes and playlists entries go too.`)) return;
    const res = await apiSafe<{ deleted: number }>("/api/admin/catalog", { method: "POST", json: { action: "delete-many", ids: selected } });
    if (!res) {
      toast("Could not delete the selected songs. The server may be read-only.", "error");
      return;
    }
    toast(`Deleted ${res.deleted} songs.`, "success");
    setSelected([]);
    reload();
  };

  const verify = async () => {
    const res = await apiSafe<{ checked: number; verified: number; failed: number }>("/api/admin/catalog", { method: "POST", json: { action: "verify-links" } });
    if (res) toast(`Checked ${res.checked} links: ${res.verified} ok, ${res.failed} failed.`, res.failed ? "info" : "success");
    reload();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search title, era, notes" className="!max-w-[320px]" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="!w-auto !py-0 !h-9 !text-[11.5px]">
          <option value="">Any status</option>
          <option value="ready">Playable</option>
          <option value="external_only">Links only</option>
          <option value="unavailable">Unavailable</option>
          <option value="broken">Broken</option>
        </select>
        <button className="btn btn-sm" onClick={() => void verify()}>
          Verify links
        </button>
        <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
          New song
        </button>
        <button className="chip" data-active={showAll} onClick={() => setShowAll((v) => !v)} title="Include every version, not only the best one">
          All versions
        </button>
        {selected.length ? (
          <>
            <span className="text-[11px] text-muted">{selected.length} selected</span>
            <button className="btn btn-sm" onClick={() => void bulk({ tags: ["Snippet"] })}>
              Tag snippet
            </button>
            <button className="btn btn-sm" onClick={() => void bulk({ archived: 1 })}>
              Archive
            </button>
            <button className="btn btn-sm border-accent/40 text-accent-soft hover:border-accent hover:bg-accent/10" onClick={() => void bulkDelete()}>
              <IconTrash size={12} /> Delete
            </button>
            <button className="btn btn-sm" onClick={() => setSelected([])}>
              Clear
            </button>
          </>
        ) : null}
        <span className="ml-auto text-[11px] text-faint">{data?.total ?? 0} songs</span>
      </div>

      <div className="overflow-x-auto rounded-[5px] border border-white/8">
        <table className="w-full min-w-[900px] text-left text-[11.5px]">
          <thead className="bg-surface-2/60 text-faint">
            <tr>
              <th className="w-8 p-2">
                <input
                  type="checkbox"
                  checked={Boolean(data?.tracks.length) && selected.length === data?.tracks.length}
                  onChange={(e) => setSelected(e.target.checked ? (data?.tracks ?? []).map((t) => t.id) : [])}
                  aria-label="Select all"
                />
              </th>
              <th className="p-2">Title</th>
              <th className="p-2">Era</th>
              <th className="p-2">Version</th>
              <th className="p-2">Quality</th>
              <th className="p-2">Status</th>
              <th className="p-2">Len</th>
              <th className="p-2">Src</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="p-4">
                  <Skeleton className="h-24 w-full" />
                </td>
              </tr>
            ) : (
              (data?.tracks ?? []).map((track: Track) => (
                <tr key={track.id} className="border-t border-white/5 hover:bg-white/[0.03]">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(track.id)}
                      onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, track.id] : prev.filter((id) => id !== track.id)))}
                      aria-label={`Select ${track.title}`}
                    />
                  </td>
                  <td className="max-w-[280px] truncate p-2 text-bone">{track.title}</td>
                  <td className="p-2 text-muted">{track.eraName}</td>
                  <td className="p-2 text-faint">{track.versionLabel ?? "—"}</td>
                  <td className="p-2 text-faint">{track.quality ?? "—"}</td>
                  <td className="p-2">
                    <Tag tone={track.audioStatus === "ready" ? "moss" : track.audioStatus === "broken" ? "accent" : "gold"}>{track.audioStatus}</Tag>
                  </td>
                  <td className="p-2 text-faint num">{formatDuration(track.durationSec)}</td>
                  <td className="p-2 text-faint">{track.selectedSource ?? "—"}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      <button className="text-faint hover:text-bone" onClick={() => setEditing(track)} aria-label="Edit">
                        <IconEdit size={13} />
                      </button>
                      <button
                        className="text-faint hover:text-accent-soft"
                        aria-label={`Delete ${track.title}`}
                        onClick={async () => {
                          if (!window.confirm(`Delete "${track.title}" for good?`)) return;
                          const res = await apiSafe("/api/admin/catalog", { method: "POST", json: { action: "delete", id: track.id } });
                          if (!res) {
                            toast("Could not delete this song.", "error");
                            return;
                          }
                          toast("Song deleted.", "success");
                          reload();
                        }}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && data.pages > 1 ? (
        <div className="flex items-center justify-between">
          <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span className="text-[11px] text-muted num">
            Page {page} of {data.pages}
          </span>
          <button className="btn btn-sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      ) : null}

      {editing ? <SongEditor track={editing} eras={data?.eras ?? []} onClose={() => setEditing(null)} onSaved={reload} /> : null}
      {creating ? <NewSong eras={data?.eras ?? []} onClose={() => setCreating(false)} onSaved={reload} /> : null}
      <Duplicates onMerged={reload} />
    </div>
  );
}

function SongEditor({
  track,
  eras,
  onClose,
  onSaved,
}: {
  track: Track;
  eras: { id: number; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    title: track.title,
    artist: track.artist ?? "",
    era_id: track.eraId,
    quality: track.quality ?? "",
    availability: track.availability ?? "",
    tags: track.tags.join(", "),
    notes: track.notes,
    duration_sec: track.durationSec ?? "",
  });

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className="relative max-h-[88vh] w-full max-w-[640px] overflow-y-auto rounded-[6px] border border-white/10 bg-surface p-5">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <p className="eyebrow">Edit song {track.id}</p>
            <p className="text-[14px] text-bone">{track.title}</p>
          </div>
          <button className="btn btn-sm btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <IconClose size={14} />
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">
            Title
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="field">
            Artist
            <input value={form.artist} onChange={(e) => setForm({ ...form, artist: e.target.value })} />
          </label>
          <label className="field">
            Era
            <select value={form.era_id} onChange={(e) => setForm({ ...form, era_id: Number(e.target.value) })}>
              {eras.map((era) => (
                <option key={era.id} value={era.id}>
                  {era.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Quality
            <input value={form.quality} onChange={(e) => setForm({ ...form, quality: e.target.value })} />
          </label>
          <label className="field">
            Availability
            <input value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} />
          </label>
          <label className="field sm:col-span-2">
            Tags (comma separated)
            <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </label>
          <label className="field">
            Duration (seconds)
            <input type="number" value={form.duration_sec} onChange={(e) => setForm({ ...form, duration_sec: e.target.value })} />
          </label>
          <label className="field sm:col-span-2">
            Notes
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <button
            className="btn btn-sm"
            onClick={async () => {
              await api("/api/admin/catalog", { method: "POST", json: { action: "unlock", id: track.id } });
              toast("Manual locks cleared. The tracker owns these fields again.", "success");
              onSaved();
            }}
          >
            Unlock for tracker sync
          </button>
          <div className="flex gap-2">
            <button
              className="btn btn-sm"
              onClick={async () => {
                if (!window.confirm(`Delete "${track.title}" for good? Its sources and likes go with it.`)) return;
                await api("/api/admin/catalog", { method: "POST", json: { action: "delete", id: track.id } });
                toast("Song deleted.", "success");
                onSaved();
                onClose();
              }}
            >
              <IconTrash size={12} /> Delete
            </button>
            <button className="btn btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await api("/api/admin/catalog", {
                  method: "PATCH",
                  json: {
                    ids: [track.id],
                    patch: {
                      ...form,
                      tags: form.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
                      duration_sec: form.duration_sec === "" ? null : Number(form.duration_sec),
                    },
                    lock: true,
                  },
                });
                toast("Saved. These fields are locked against tracker sync.", "success");
                onSaved();
                onClose();
              }}
            >
              <IconCheck size={12} /> Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function NewSong({ eras, onClose, onSaved }: { eras: { id: number; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    artist: "Playboi Carti",
    eraId: eras[0]?.id ?? 0,
    versionKey: "og",
    recordingType: "",
    quality: "",
    availability: "",
    durationSec: "",
    tags: "",
    producers: "",
    features: "",
    notes: "",
  });

  const save = async () => {
    if (!form.title.trim() || !form.eraId) {
      toast("Add a title and an era.", "info");
      return;
    }
    setSaving(true);
    const res = await apiSafe<{ id: number }>("/api/admin/catalog", { method: "POST", json: { action: "create", ...form } });
    setSaving(false);
    if (!res) return;
    toast("Song added.", "success");
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className="relative max-h-[88vh] w-full max-w-[640px] overflow-y-auto rounded-[6px] border border-white/10 bg-surface p-5">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <p className="eyebrow">New song</p>
            <p className="text-[14px] text-bone">Add a recording to your catalogue</p>
          </div>
          <button className="btn btn-sm btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <IconClose size={14} />
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">
            Title
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Song title" />
          </label>
          <label className="field">
            Artist
            <input value={form.artist} onChange={(e) => setForm({ ...form, artist: e.target.value })} />
          </label>
          <label className="field">
            Era
            <select value={form.eraId} onChange={(e) => setForm({ ...form, eraId: Number(e.target.value) })}>
              {eras.map((era) => (
                <option key={era.id} value={era.id}>
                  {era.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Version (og, demo, snippet, v1…)
            <input value={form.versionKey} onChange={(e) => setForm({ ...form, versionKey: e.target.value })} />
          </label>
          <label className="field">
            Recording type
            <input value={form.recordingType} onChange={(e) => setForm({ ...form, recordingType: e.target.value })} placeholder="OG, Demo, Snippet…" />
          </label>
          <label className="field">
            Quality
            <input value={form.quality} onChange={(e) => setForm({ ...form, quality: e.target.value })} placeholder="CD Quality" />
          </label>
          <label className="field">
            Availability
            <input value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} placeholder="Full" />
          </label>
          <label className="field">
            Duration (seconds)
            <input type="number" value={form.durationSec} onChange={(e) => setForm({ ...form, durationSec: e.target.value })} />
          </label>
          <label className="field">
            Tags (comma separated)
            <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </label>
          <label className="field">
            Producers (comma separated)
            <input value={form.producers} onChange={(e) => setForm({ ...form, producers: e.target.value })} />
          </label>
          <label className="field">
            Features (comma separated)
            <input value={form.features} onChange={(e) => setForm({ ...form, features: e.target.value })} />
          </label>
          <label className="field sm:col-span-2">
            Notes
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => void save()}>
            <IconCheck size={12} /> {saving ? "Saving…" : "Add song"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Duplicates({ onMerged }: { onMerged: () => void }) {
  const { data, reload } = useFetch<{ groups: { group_key: string; c: number; ids: string; titles: string }[] }>("/api/admin/system?section=duplicates");
  const { toast } = useToast();
  return (
    <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
      <p className="eyebrow mb-2">Version groups (same base title)</p>
      <p className="mb-3 text-[10.5px] text-muted">
        Groups with more than one row are alternate versions and stay together. To merge true duplicates, pick the target id and the duplicate ids.
      </p>
      {data?.groups.length ? (
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {data.groups.slice(0, 20).map((group) => (
            <div key={group.group_key} className="flex flex-wrap items-center gap-2 border-b border-white/5 py-1 text-[11px] last:border-0">
              <span className="min-w-0 flex-1 truncate text-muted">{group.titles}</span>
              <span className="text-faint num">ids {group.ids}</span>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const ids = group.ids.split(",").map(Number);
                  const targetId = String(ids[0]);
                  const input = prompt("Target song id (keeps metadata and likes):", targetId);
                  if (!input) return;
                  const sourceIds = ids.filter((id) => id !== Number(input));
                  await apiSafe("/api/admin/catalog", { method: "POST", json: { action: "merge", targetId: Number(input), sourceIds } });
                  toast("Merged.", "success");
                  reload();
                  onMerged();
                }}
              >
                Merge
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted">No multi-version groups found.</p>
      )}
    </div>
  );
}

/* -------------------------------- trackers ------------------------------- */

function Trackers() {
  const { toast } = useToast();
  const [running, setRunning] = useState(false);
  const { data, loading, reload } = useFetch<{
    last: { status: string; started_at: string; finished_at: string; added: number; updated: number; removed: number; errors: string; trigger: string } | null;
    runs: { id: number; status: string; trigger: string; added: number; updated: number; unchanged: number; removed: number; started_at: string; errors: string }[];
    lastSyncAt: string | null;
  }>("/api/admin/sync");

  const run = async () => {
    setRunning(true);
    const res = await apiSafe<{ status: string; added: number; updated: number; archived: number; errors: string[] }>("/api/admin/sync", { method: "POST" });
    setRunning(false);
    if (res) {
      toast(`Sync ${res.status}: ${res.added} added, ${res.updated} updated, ${res.archived} archived.${res.errors.length ? ` ${res.errors[0]}` : ""}`, res.errors.length ? "error" : "success");
      reload();
    } else toast("Sync failed.", "error");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-[5px] border border-white/8 bg-surface/40 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-bone">Tracker synchronization</p>
          <p className="mt-0.5 text-[11px] text-muted">
            Last sync {data?.lastSyncAt ? new Date(data.lastSyncAt).toLocaleString() : "never"} · automatic sync runs every {process.env.NEXT_PUBLIC_TRACKER_SYNC ?? "6"} hours when configured.
          </p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => void run()} disabled={running}>
          <IconUpload size={12} /> {running ? "Syncing…" : "Sync now"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-[5px] border border-white/8">
        <table className="w-full min-w-[680px] text-left text-[11.5px]">
          <thead className="bg-surface-2/60 text-faint">
            <tr>
              <th className="p-2">Started</th>
              <th className="p-2">Trigger</th>
              <th className="p-2">Status</th>
              <th className="p-2">Added</th>
              <th className="p-2">Updated</th>
              <th className="p-2">Unchanged</th>
              <th className="p-2">Archived</th>
              <th className="p-2">Errors</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="p-4">
                  <Skeleton className="h-16 w-full" />
                </td>
              </tr>
            ) : (
              (data?.runs ?? []).map((row) => (
                <tr key={row.id} className="border-t border-white/5">
                  <td className="p-2 text-muted">{new Date(row.started_at).toLocaleString()}</td>
                  <td className="p-2 text-faint">{row.trigger}</td>
                  <td className="p-2">
                    <Tag tone={row.status === "ok" ? "moss" : row.status === "error" ? "accent" : "gold"}>{row.status}</Tag>
                  </td>
                  <td className="p-2 num text-bone">{row.added}</td>
                  <td className="p-2 num text-bone">{row.updated}</td>
                  <td className="p-2 num text-faint">{row.unchanged}</td>
                  <td className="p-2 num text-faint">{row.removed}</td>
                  <td className="max-w-[240px] truncate p-2 text-[10.5px] text-faint">{row.errors && row.errors !== "[]" ? row.errors : "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[10.5px] leading-relaxed text-faint">
        Duplicate rules: a recording present in both trackers keeps one song row with two sources. The primary source is chosen pseudo-randomly from a hash
        of the song key, so it stays the same between syncs, and falls back to the other source when unavailable. Manual edits are locked.
      </p>
    </div>
  );
}

/* ---------------------------------- eras --------------------------------- */

function Eras() {
  const { toast } = useToast();
  const { data, loading, reload } = useFetch<{ eras: { id: number; name: string; slug: string; description: string; accent: string; cover_path: string | null; period_start: string | null; period_end: string | null; track_count: number; is_hidden: number; sort_order: number }[] }>(
    "/api/admin/system?section=music",
  );
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", periodStart: "", periodEnd: "", description: "", accent: "#d9482b" });
  const [editingId, setEditingId] = useState<number | null>(null);

  const uploadCover = async (file: File, eraId: number) => {
    const body = new FormData();
    body.set("file", file);
    body.set("target", "era");
    body.set("targetId", String(eraId));
    const res = await fetch("/api/admin/artwork", { method: "POST", body });
    const result = (await res.json()) as { url?: string; error?: string };
    if (result.url) {
      toast("Cover saved.", "success");
      reload();
    } else toast(result.error ?? "Upload failed.", "error");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="New era name" className="!max-w-[260px]" />
        <input value={form.periodStart} onChange={(e) => setForm({ ...form, periodStart: e.target.value })} placeholder="Start year" className="!max-w-[110px]" />
        <input value={form.periodEnd} onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} placeholder="End year" className="!max-w-[110px]" />
        <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className="!max-w-[280px]" />
        <button
          className="btn btn-primary btn-sm"
          disabled={!form.name.trim() || creating}
          onClick={async () => {
            setCreating(true);
            await api("/api/admin/eras", { method: "POST", json: form });
            setCreating(false);
            setForm({ name: "", periodStart: "", periodEnd: "", description: "", accent: "#d9482b" });
            toast("Era created.", "success");
            reload();
          }}
        >
          Create era
        </button>
      </div>

      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="space-y-1">
          {(data?.eras ?? []).map((era) => (
            <div key={era.id} className="rounded-[4px] border border-white/8 bg-surface/30 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-sm" style={{ background: era.accent }} />
                <span className="text-[12px] text-bone">{era.name}</span>
                <span className="text-[10.5px] text-faint">
                  {era.period_start ?? "?"}–{era.period_end ?? "?"} · {era.track_count} tracks · /{era.slug}
                </span>
                {era.is_hidden ? <Tag>hidden</Tag> : null}
                <button className="btn btn-sm ml-auto" onClick={() => setEditingId(editingId === era.id ? null : era.id)}>
                  {editingId === era.id ? "Close" : "Edit"}
                </button>
                <label className="btn btn-sm cursor-pointer">
                  <IconUpload size={11} /> Cover
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadCover(e.target.files[0], era.id)} />
                </label>
                <button
                  className="btn btn-sm text-accent"
                  onClick={async () => {
                    const sourceId = prompt("Merge this era into another era. Give the target era id:");
                    if (!sourceId) return;
                    await api("/api/admin/eras", { method: "PATCH", json: { id: Number(sourceId), action: "merge", sourceId: era.id } });
                    toast("Era merged.", "success");
                    reload();
                  }}
                >
                  Merge
                </button>
              </div>
              {editingId === era.id ? (
                <div className="mt-2 grid gap-2 border-t border-white/8 pt-2 sm:grid-cols-2">
                  <input defaultValue={era.name} onBlur={async (e) => {
                    if (e.target.value !== era.name) {
                      await api("/api/admin/eras", { method: "PATCH", json: { id: era.id, name: e.target.value } });
                      reload();
                    }
                  }} placeholder="Name" />
                  <input defaultValue={era.description} onBlur={async (e) => {
                    if (e.target.value !== era.description) {
                      await api("/api/admin/eras", { method: "PATCH", json: { id: era.id, description: e.target.value } });
                      reload();
                    }
                  }} placeholder="Description" />
                  <input defaultValue={era.period_start ?? ""} onBlur={async (e) => {
                    await api("/api/admin/eras", { method: "PATCH", json: { id: era.id, periodStart: e.target.value } });
                    reload();
                  }} placeholder="Start year" />
                  <input defaultValue={era.period_end ?? ""} onBlur={async (e) => {
                    await api("/api/admin/eras", { method: "PATCH", json: { id: era.id, periodEnd: e.target.value } });
                    reload();
                  }} placeholder="End year" />
                  <div className="flex gap-2">
                    <input type="color" value={era.accent} onChange={async (e) => {
                      await api("/api/admin/eras", { method: "PATCH", json: { id: era.id, accent: e.target.value } });
                      reload();
                    }} className="h-9 w-16 !p-1" />
                    <button className="btn btn-sm" onClick={async () => {
                      await api("/api/admin/eras", { method: "PATCH", json: { id: era.id, isHidden: !era.is_hidden } });
                      reload();
                    }}>
                      {era.is_hidden ? "Show" : "Hide"}
                    </button>
                  </div>
                  <p className="text-[10px] text-faint sm:col-span-2">Cover: {era.cover_path ?? "none (typographic artwork in use)"}</p>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ announcements ---------------------------- */

function AnnouncementsAdmin() {
  const { toast } = useToast();
  const { data, loading, reload } = useFetch<{ announcements: Announcement[] }>("/api/announcements?scope=all");
  const [form, setForm] = useState({
    title: "",
    body: "",
    category: "News",
    priority: "normal",
    pinned: false,
    status: "draft",
    publishAt: "",
    expiresAt: "",
    coverPath: "",
  });
  const [editingId, setEditingId] = useState<number | null>(null);

  const reset = () =>
    setForm({ title: "", body: "", category: "News", priority: "normal", pinned: false, status: "draft", publishAt: "", expiresAt: "", coverPath: "" });

  const submit = async () => {
    if (editingId) {
      await apiSafe(`/api/announcements/${editingId}`, {
        method: "PATCH",
        json: { ...form, publishAt: form.publishAt || undefined },
      });
    } else {
      await api("/api/announcements", {
        method: "POST",
        json: { ...form, publishAt: form.publishAt ? new Date(form.publishAt).toISOString() : undefined, expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined },
      });
    }
    toast(editingId ? "Announcement updated." : "Announcement saved.", "success");
    reset();
    setEditingId(null);
    reload();
  };

  const uploadCover = async (file: File) => {
    const body = new FormData();
    body.set("file", file);
    body.set("target", "announcement");
    body.set("targetId", "0");
    const res = await fetch("/api/admin/artwork", { method: "POST", body });
    const result = (await res.json()) as { url?: string; error?: string };
    if (result.url) setForm((prev) => ({ ...prev, coverPath: result.url! }));
    else toast(result.error ?? "Upload failed.", "error");
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="space-y-2">
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : (data?.announcements ?? []).length ? (
          data!.announcements.map((item) => (
            <div key={item.id} className="rounded-[4px] border border-white/8 bg-surface/30 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Tag tone={item.category === "Important" ? "accent" : "gold"}>{item.category}</Tag>
                <Tag>{item.status}</Tag>
                {item.pinned ? <Tag tone="moss">Pinned</Tag> : null}
                <span className="ml-auto text-[10px] text-faint">{new Date(item.publishAt).toLocaleString()}</span>
              </div>
              <p className="mt-1.5 text-[12.5px] text-bone">{item.title}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">{item.body}</p>
              <div className="mt-2 flex gap-2">
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setEditingId(item.id);
                    setForm({
                      title: item.title,
                      body: item.body,
                      category: item.category,
                      priority: item.priority,
                      pinned: item.pinned,
                      status: item.status,
                      publishAt: item.publishAt?.slice(0, 16) ?? "",
                      expiresAt: item.expiresAt?.slice(0, 16) ?? "",
                      coverPath: item.coverPath ?? "",
                    });
                  }}
                >
                  Edit
                </button>
                <button
                  className="btn btn-sm text-accent"
                  onClick={async () => {
                    if (!confirm("Delete this announcement?")) return;
                    await apiSafe(`/api/announcements/${item.id}`, { method: "DELETE" });
                    toast("Deleted.", "success");
                    reload();
                  }}
                >
                  <IconTrash size={11} /> Delete
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className="text-[12px] text-muted">No announcements yet. Write the first one on the right.</p>
        )}
      </div>

      <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
        <p className="eyebrow mb-3">{editingId ? "Edit announcement" : "New announcement"}</p>
        <div className="space-y-2">
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" maxLength={120} />
          <textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Description" />
          <div className="grid grid-cols-2 gap-2">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {["News", "New Music", "Tracker Update", "Event", "Community", "Platform Update", "Important"].map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {["low", "normal", "high", "critical"].map((priority) => (
                <option key={priority}>{priority}</option>
              ))}
            </select>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </select>
            <label className="flex items-center gap-2 text-[11px] text-muted">
              <input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> Pin to top
            </label>
            <label className="field col-span-2">
              Publish at (empty = now)
              <input type="datetime-local" value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} />
            </label>
            <label className="field col-span-2">
              Expires at (optional)
              <input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <label className="btn btn-sm cursor-pointer">
              <IconUpload size={11} /> Cover
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadCover(e.target.files[0])} />
            </label>
            {form.coverPath ? <span className="truncate text-[10px] text-faint">{form.coverPath}</span> : null}
          </div>
          <button className="btn btn-primary btn-sm w-full" onClick={() => void submit()} disabled={form.title.length < 3 || form.body.length < 5}>
            {editingId ? "Save changes" : "Save announcement"}
          </button>
          {editingId ? (
            <button className="btn btn-sm w-full" onClick={() => { setEditingId(null); reset(); }}>
              Cancel edit
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- users --------------------------------- */

function Users() {
  const { toast } = useToast();
  const { data, loading, reload } = useFetch<{ users: { id: number; username: string; email: string | null; role: string; banned: number; created_at: string }[] }>("/api/admin/users");
  return (
    <div className="overflow-x-auto rounded-[5px] border border-white/8">
      <table className="w-full min-w-[640px] text-left text-[11.5px]">
        <thead className="bg-surface-2/60 text-faint">
          <tr>
            <th className="p-2">User</th>
            <th className="p-2">Email</th>
            <th className="p-2">Role</th>
            <th className="p-2">Joined</th>
            <th className="p-2">Banned</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={5} className="p-4">
                <Skeleton className="h-16 w-full" />
              </td>
            </tr>
          ) : (
            (data?.users ?? []).map((user) => (
              <tr key={user.id} className="border-t border-white/5">
                <td className="p-2 text-bone">{user.username}</td>
                <td className="p-2 text-muted">{user.email ?? "—"}</td>
                <td className="p-2">
                  <select
                    value={user.role}
                    className="!w-auto !py-1 !text-[11px]"
                    onChange={async (e) => {
                      const res = await apiSafe("/api/admin/users", { method: "PATCH", json: { id: user.id, role: e.target.value } });
                      if (res) {
                        toast("Role changed. The user must sign in again.", "success");
                        reload();
                      } else toast("You cannot assign that role.", "error");
                    }}
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-2 text-faint">{new Date(user.created_at).toLocaleDateString()}</td>
                <td className="p-2">
                  <button
                    className={`btn btn-sm ${user.banned ? "text-accent" : ""}`}
                    onClick={async () => {
                      await apiSafe("/api/admin/users", { method: "PATCH", json: { id: user.id, banned: !user.banned } });
                      reload();
                    }}
                  >
                    {user.banned ? "Unban" : "Ban"}
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/* --------------------------------- lyrics -------------------------------- */

function Lyrics() {
  const { toast } = useToast();
  const { data, loading, reload } = useFetch<{
    submissions: { id: number; song_id: number; title: string; username: string; lines: { t: number | null; text: string }[]; status: string; source?: string | null }[];
    songs: { id: number; title: string; era: string; synced: number; status: string; updated_at: string }[];
  }>("/api/admin/system?section=lyrics");
  const [songId, setSongId] = useState("");
  const [text, setText] = useState("");
  const [source, setSource] = useState("Staff transcription");
  const [reviewing, setReviewing] = useState<{
    id: number;
    song_id: number;
    title: string;
    username: string;
    lines: { t: number | null; text: string }[];
    source?: string | null;
  } | null>(null);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
          <p className="eyebrow mb-2">Lyrics editor</p>
          <div className="flex gap-2">
            <input value={songId} onChange={(e) => setSongId(e.target.value)} placeholder="Song id" className="!max-w-[120px]" />
            <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Source" />
          </div>
          <label className="btn btn-sm mt-2 cursor-pointer">
            <IconUpload size={12} /> Load .ttml / .lrc / .txt file
            <input
              type="file"
              accept=".ttml,.xml,.lrc,.txt,text/plain,application/ttml+xml"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setText((await file.text()).slice(0, 400000));
                if (/\.(ttml|xml)$/i.test(file.name)) setSource("TTML import");
                e.target.value = "";
              }}
            />
          </label>
          <textarea
            rows={10}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"TTML, or LRC: [00:12.40] First line\n[00:16.00] Second line"}
            className="mt-2 font-mono !text-[11px]"
          />
          <button
            className="btn btn-primary btn-sm mt-2"
            disabled={!songId || text.trim().length < 3}
            onClick={async () => {
              const res = await apiSafe<{ lines: number; synced: boolean }>("/api/admin/system", {
                method: "POST",
                json: { action: "lyrics-save", songId: Number(songId), text, source, status: "published" },
              });
              if (res) {
                toast(`Saved ${res.lines} lines (${res.synced ? "synced" : "plain"}).`, "success");
                reload();
              } else toast("Could not save lyrics.", "error");
            }}
          >
            Save lyrics
          </button>
          <p className="mt-2 text-[10px] leading-relaxed text-faint">
            TTML (word-by-word, Apple Music style) and LRC with [mm:ss.xx] prefixes both sync to the player. Only add lyrics you are allowed to distribute. Songs without lyrics show a clean empty state.
          </p>
        </div>

        <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
          <p className="eyebrow mb-2">Published lyrics</p>
          {loading ? <Skeleton className="h-16 w-full" /> : (data?.songs ?? []).length ? (
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {data!.songs.map((song) => (
                <button
                  key={song.id}
                  className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-[11px] hover:bg-white/5"
                  onClick={() => setSongId(String(song.id))}
                >
                  <span className="min-w-0 flex-1 truncate text-muted">
                    #{song.id} {song.title} · {song.era}
                  </span>
                  <Tag tone={song.synced ? "moss" : "gold"}>{song.synced ? "synced" : "plain"}</Tag>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted">No lyrics published yet.</p>
          )}
        </div>
      </div>

      <div className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
        <p className="eyebrow mb-2">Corrections from users</p>
        {(data?.submissions ?? []).length ? (
          <div className="space-y-2">
            {data!.submissions.map((submission) => (
              <div key={submission.id} className="rounded border border-white/8 p-2">
                <p className="text-[11.5px] text-bone">
                  #{submission.song_id} {submission.title} · {submission.username ?? "guest"}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Tag tone={submission.lines.some((line) => line.t != null) ? "moss" : "gold"}>{submission.lines.some((line) => line.t != null) ? "synced" : "plain"}</Tag>
                  <Tag>{submission.source || "Community"}</Tag>
                </div>
                <p className="mt-1 line-clamp-3 whitespace-pre-line text-[10.5px] text-muted">
                  {submission.lines.map((line) => line.text).join("\n")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="btn btn-primary btn-sm" onClick={() => setReviewing(submission)}>
                    Review with player
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      await apiSafe("/api/admin/system", { method: "POST", json: { action: "lyrics-approve", id: submission.id } });
                      toast("Approved and published.", "success");
                      reload();
                    }}
                  >
                    Approve
                  </button>
                  <button
                    className="btn btn-sm text-accent"
                    onClick={async () => {
                      await apiSafe("/api/admin/system", { method: "POST", json: { action: "lyrics-reject", id: submission.id } });
                      reload();
                    }}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-muted">No pending corrections.</p>
        )}
      </div>
      <LyricsReviewModal
        submission={reviewing}
        onClose={() => setReviewing(null)}
        onDone={() => {
          setReviewing(null);
          reload();
        }}
      />
    </div>
  );
}

function LyricsReviewModal({
  submission,
  onClose,
  onDone,
}: {
  submission: { id: number; song_id: number; title: string; username: string; lines: { t: number | null; text: string }[] } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const player = usePlayer();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const startedRef = useRef<number | null>(null);
  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    if (!submission) return;
    if (startedRef.current === submission.id) return;
    startedRef.current = submission.id;
    void apiSafe<{ track: Track }>(`/api/tracks/${submission.song_id}`).then((res) => {
      if (res?.track) void playerRef.current.playQueue([res.track], 0, "Lyrics review");
    });
  }, [submission]);

  const finish = () => {
    playerRef.current.pause();
    startedRef.current = null;
    onClose();
  };

  if (!submission) return null;
  const lines = submission.lines;
  const synced = lines.some((line) => line.t != null);
  const activeIndex = synced
    ? lines.reduce((acc, line, i) => (line.t != null && line.t <= player.position + 0.15 ? i : acc), -1)
    : -1;
  const duration = player.duration || 0;

  const review = async (action: "lyrics-approve" | "lyrics-reject") => {
    setBusy(true);
    const res = await apiSafe("/api/admin/system", { method: "POST", json: { action, id: submission.id } });
    setBusy(false);
    if (!res) {
      toast("Could not save the review.", "error");
      return;
    }
    toast(action === "lyrics-approve" ? "Approved and published." : "Submission rejected.", "success");
    playerRef.current.pause();
    startedRef.current = null;
    onDone();
  };

  return (
    <Modal open onClose={finish} title={`Review lyrics · ${submission.title}`} width="680px">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <Tag tone={synced ? "moss" : "gold"}>{synced ? "Synced" : "Plain"}</Tag>
          <span>by {submission.username ?? "guest"}</span>
          <span className="text-faint">Song #{submission.song_id}</span>
          {player.current && player.current.id !== submission.song_id ? (
            <span className="text-accent-soft">Another song is playing in the player.</span>
          ) : null}
        </div>

        <div className="max-h-[46dvh] space-y-2 overflow-y-auto overscroll-contain rounded-[5px] border border-white/8 bg-ink/40 p-3 text-[14px] leading-[1.6]">
          {lines.length ? (
            lines.map((line, i) => (
              <p
                key={i}
                onClick={() => line.t != null && player.seek(line.t)}
                className={`${line.t != null ? "cursor-pointer" : ""} ${
                  i === activeIndex ? "font-semibold text-bone" : activeIndex >= 0 && i < activeIndex ? "text-muted/50" : "text-muted"
                }`}
              >
                {line.text || "…"}
              </p>
            ))
          ) : (
            <p className="text-[12px] text-muted">This submission has no lines.</p>
          )}
        </div>

        <div>
          <div
            className="relative h-[4px] cursor-pointer rounded-full bg-white/15"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (duration) player.seek(((e.clientX - rect.left) / rect.width) * duration);
            }}
          >
            <div className="absolute inset-y-0 left-0 rounded-full bg-bone" style={{ width: `${duration ? Math.min(100, (player.position / duration) * 100) : 0}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[10.5px] text-faint num">
            <span>{formatDuration(player.position)}</span>
            <span>{player.loading ? "Loading…" : formatDuration(duration || player.current?.durationSec)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className="btn btn-sm" onClick={() => void player.toggle()}>
            {player.playing ? "Pause" : "Play"}
          </button>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" disabled={busy} onClick={finish}>
              Close
            </button>
            <button className="btn btn-sm text-accent" disabled={busy} onClick={() => void review("lyrics-reject")}>
              Decline
            </button>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void review("lyrics-approve")}>
              Approve
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* --------------------------------- reports ------------------------------- */

function Reports() {
  const { toast } = useToast();
  const { data, loading, reload } = useFetch<{ reports: { id: number; reporter: string | null; target_type: string; target_id: string; reason: string; status: string; created_at: string }[] }>(
    "/api/admin/system?section=reports",
  );
  return (
    <div className="space-y-2">
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : (data?.reports ?? []).length ? (
        data!.reports.map((report) => (
          <div key={report.id} className="rounded-[4px] border border-white/8 bg-surface/30 p-3">
            <div className="flex items-center gap-2">
              <Tag tone={report.status === "open" ? "accent" : "moss"}>{report.status}</Tag>
              <span className="text-[11px] text-muted">
                {report.target_type} #{report.target_id} · by {report.reporter ?? "guest"}
              </span>
              <span className="ml-auto text-[10px] text-faint">{new Date(report.created_at).toLocaleString()}</span>
            </div>
            <p className="mt-1 text-[12px] text-bone">{report.reason}</p>
            {report.status === "open" ? (
              <div className="mt-2 flex gap-2">
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    await apiSafe("/api/admin/system", { method: "POST", json: { action: "resolve-report", id: report.id, status: "resolved", notes: "Handled" } });
                    toast("Report resolved.", "success");
                    reload();
                  }}
                >
                  Resolve
                </button>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    await apiSafe("/api/admin/system", { method: "POST", json: { action: "resolve-report", id: report.id, status: "dismissed", notes: "No action" } });
                    reload();
                  }}
                >
                  Dismiss
                </button>
              </div>
            ) : null}
          </div>
        ))
      ) : (
        <p className="text-[12px] text-muted">No reports.</p>
      )}
    </div>
  );
}

/* --------------------------------- flags --------------------------------- */

function Flags() {
  const { data, loading, reload } = useFetch<{ flags: { key: string; enabled: number; description: string }[] }>("/api/admin/system?section=flags");
  return (
    <div className="space-y-2">
      {loading ? (
        <Skeleton className="h-20 w-full" />
      ) : (
        (data?.flags ?? []).map((flag) => (
          <div key={flag.key} className="flex items-center gap-3 rounded-[4px] border border-white/8 bg-surface/30 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-bone">{flag.key}</p>
              <p className="text-[10.5px] text-muted">{flag.description}</p>
            </div>
            <button
              className="btn btn-sm"
              onClick={async () => {
                await apiSafe("/api/admin/system", { method: "POST", json: { action: "flag", key: flag.key, enabled: !flag.enabled } });
                reload();
              }}
            >
              {flag.enabled ? "Enabled" : "Disabled"}
            </button>
          </div>
        ))
      )}
      <div className="rounded-[4px] border border-white/8 p-3 text-[10.5px] leading-relaxed text-faint">
        Broken links and duplicate groups live under Catalog. Downloads require a signed-in account even when the flag is on.
      </div>
    </div>
  );
}

/* --------------------------------- audit --------------------------------- */

function Audit() {
  const { data, loading } = useFetch<{ logs: { id: number; actor: string | null; action: string; target: string; details: string; created_at: string }[] }>(
    "/api/admin/system?section=audit",
  );
  return (
    <div className="overflow-x-auto rounded-[5px] border border-white/8">
      <table className="w-full min-w-[720px] text-left text-[11px]">
        <thead className="bg-surface-2/60 text-faint">
          <tr>
            <th className="p-2">When</th>
            <th className="p-2">Actor</th>
            <th className="p-2">Action</th>
            <th className="p-2">Target</th>
            <th className="p-2">Details</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={5} className="p-4">
                <Skeleton className="h-16 w-full" />
              </td>
            </tr>
          ) : (
            (data?.logs ?? []).map((log) => (
              <tr key={log.id} className="border-t border-white/5">
                <td className="p-2 text-faint">{new Date(log.created_at).toLocaleString()}</td>
                <td className="p-2 text-muted">{log.actor ?? "system"}</td>
                <td className="p-2 text-bone">{log.action}</td>
                <td className="p-2 text-faint">{log.target}</td>
                <td className="max-w-[320px] truncate p-2 text-faint">{log.details}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

