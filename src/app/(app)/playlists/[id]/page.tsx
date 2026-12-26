"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { api, apiSafe } from "@/lib/client/api";
import type { PlaylistSummary, Track } from "@/lib/types";
import { TrackList } from "@/components/tracks";
import { Cover, EmptyState, Skeleton, Tag, formatLongDuration } from "@/components/ui/primitives";
import { IconDownload, IconHeart, IconPlay, IconShuffle, IconTrash, IconUpload } from "@/components/ui/icons";

export default function PlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me } = useAuth();
  const { toast } = useToast();
  const player = usePlayer();
  const { data, loading, reload } = useFetch<{ playlist: PlaylistSummary; tracks: Track[] }>(`/api/playlists/${id}`, [id]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const playlist = data?.playlist;
  const tracks = data?.tracks ?? [];
  const isOwner = playlist?.ownerId === me?.id;
  const duration = tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0);

  if (loading || !playlist) {
    return (
      <div className="px-4 py-8 md:px-8">
        <Skeleton className="h-32 w-full" />
        <div className="mt-6 space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const save = async () => {
    await api(`/api/playlists/${id}`, { method: "PATCH", json: { name, description } });
    setEditing(false);
    reload();
    toast("Playlist updated.", "success");
  };

  const uploadCover = async (file: File) => {
    const form = new FormData();
    form.set("file", file);
    form.set("target", "playlist");
    form.set("targetId", id);
    const res = await fetch("/api/admin/artwork", { method: "POST", body: form });
    const json = (await res.json()) as { url?: string; error?: string };
    if (json.url) {
      await api(`/api/playlists/${id}`, { method: "PATCH", json: { coverPath: json.url } });
      reload();
      toast("Cover saved.", "success");
    } else {
      toast(json.error ?? "Cover upload failed.", "error");
    }
  };

  return (
    <div>
      <section className="border-b border-white/8 bg-gradient-to-b from-white/[0.04] to-transparent px-4 pb-7 pt-8 md:px-8">
        <div className="flex flex-col gap-5 md:flex-row md:items-end">
          <Cover era={playlist.name} cover={playlist.coverPath} size="lg" className="!h-[160px] !w-[160px] md:!h-[200px] md:!w-[200px]" />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{playlist.smartRules ? "Smart playlist" : "Playlist"} {playlist.isPublic ? "· Public" : "· Private"}</p>
            {editing ? (
              <div className="mt-2 max-w-[520px] space-y-2">
                <input value={name} onChange={(e) => setName(e.target.value)} className="!text-[18px] !font-medium" />
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
                <div className="flex gap-2">
                  <button className="btn btn-primary btn-sm" onClick={() => void save()}>
                    Save
                  </button>
                  <button className="btn btn-sm" onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 className="display mt-1.5 text-[38px] leading-none text-bone md:text-[50px]">{playlist.name}</h1>
                {playlist.description ? <p className="mt-2 max-w-[70ch] text-[12px] text-muted">{playlist.description}</p> : null}
              </>
            )}
            <p className="mt-2 text-[11px] text-muted">
              <span className="text-bone">{playlist.ownerName ?? me?.username}</span> · {tracks.length} songs {duration ? `· ${formatLongDuration(duration)}` : ""}
              {playlist.smartRules ? " · auto-updates" : ""}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button className="btn btn-primary" disabled={!tracks.length} onClick={() => void player.playQueue(tracks, 0, playlist.name)}>
                <IconPlay size={13} /> Play
              </button>
              <button
                className="btn"
                disabled={!tracks.length}
                onClick={() => {
                  player.setShuffle(true);
                  void player.playQueue([...tracks].sort(() => Math.random() - 0.5), 0, playlist.name);
                }}
              >
                <IconShuffle size={13} /> Shuffle
              </button>
              {isOwner ? (
                <>
                  <button
                    className="btn"
                    onClick={() => {
                      setName(playlist.name);
                      setDescription(playlist.description);
                      setEditing(true);
                    }}
                  >
                    Edit
                  </button>
                  <label className="btn btn-sm cursor-pointer">
                    <IconUpload size={12} /> Cover
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/avif"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && void uploadCover(e.target.files[0])}
                    />
                  </label>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      await apiSafe(`/api/playlists/${id}`, { method: "PATCH", json: { isPublic: !playlist.isPublic } });
                      reload();
                    }}
                  >
                    <IconHeart size={12} /> {playlist.isPublic ? "Make private" : "Make public"}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      const res = await apiSafe<{ id: number }>(`/api/playlists/${id}`, { method: "POST" });
                      if (res?.id) router.push(`/playlists/${res.id}`);
                    }}
                  >
                    Duplicate
                  </button>
                  <button
                    className="btn btn-sm text-accent"
                    onClick={async () => {
                      if (!confirm("Delete this playlist?")) return;
                      await apiSafe(`/api/playlists/${id}`, { method: "DELETE" });
                      router.push("/playlists");
                    }}
                  >
                    <IconTrash size={12} /> Delete
                  </button>
                </>
              ) : null}
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const manifest = {
                    name: playlist.name,
                    description: playlist.description,
                    tracks: tracks.map((t) => ({ title: t.title, artist: t.artist, era: t.eraName, duration: t.durationSec })),
                  };
                  const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${playlist.name.replace(/[^\w-]+/g, "-")}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <IconDownload size={12} /> Export
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="px-4 py-6 md:px-8">
        {playlist.smartRules ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-[4px] border border-white/8 p-3 text-[11px] text-muted">
            <span className="eyebrow">Rules</span>
            {playlist.smartRules.eraId ? <Tag>Era {playlist.smartRules.eraId}</Tag> : null}
            {playlist.smartRules.quality ? <Tag>{playlist.smartRules.quality}</Tag> : null}
            {playlist.smartRules.tags?.map((tag) => <Tag key={tag}>{tag}</Tag>)}
            {playlist.smartRules.likedOnly ? <Tag>Liked only</Tag> : null}
            {playlist.smartRules.unheard ? <Tag>Unheard</Tag> : null}
            <span className="ml-auto">This list rebuilds on every open.</span>
          </div>
        ) : null}

        {tracks.length ? (
          <div className="rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
            <TrackList tracks={tracks} label={playlist.name} virtualize height={620} />
          </div>
        ) : (
          <EmptyState
            title="This playlist is empty"
            body="Add songs from the three-dot menu on any track row. Smart playlists fill themselves."
            action={
              <Link href="/search" className="btn btn-sm">
                Find songs
              </Link>
            }
          />
        )}
      </div>
    </div>
  );
}
