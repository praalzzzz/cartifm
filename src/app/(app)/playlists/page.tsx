"use client";

import Link from "next/link";
import { useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, useToast } from "@/components/providers";
import { api } from "@/lib/client/api";
import type { EraSummary, PlaylistSummary } from "@/lib/types";
import { Cover, EmptyState, Modal, Skeleton } from "@/components/ui/primitives";
import { IconPlus } from "@/components/ui/icons";

export default function PlaylistsPage() {
  const { me } = useAuth();
  const { toast } = useToast();
  const { data, loading, reload } = useFetch<{ playlists: PlaylistSummary[] }>(me ? "/api/playlists" : null, [me?.id]);
  const { data: eras } = useFetch<{ eras: EraSummary[] }>("/api/eras");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [smart, setSmart] = useState(false);
  const [eraId, setEraId] = useState("");
  const [quality, setQuality] = useState("");
  const [tag, setTag] = useState("");

  const create = async () => {
    if (!name.trim()) return;
    const smartRules = smart
      ? {
          eraId: eraId ? Number(eraId) : undefined,
          quality: quality || undefined,
          tags: tag ? [tag] : undefined,
          limit: 100,
          sort: "plays" as const,
        }
      : undefined;
    await api("/api/playlists", { method: "POST", json: { name, description, smartRules } });
    toast("Playlist created.", "success");
    setOpen(false);
    setName("");
    setDescription("");
    setSmart(false);
    setEraId("");
    setQuality("");
    setTag("");
    reload();
  };

  if (!me) {
    return (
      <div className="px-4 py-16 md:px-8">
        <EmptyState
          title="Sign in to make playlists"
          body="Playlists, smart playlists and mixes belong to your account and sync across devices."
          action={
            <Link href="/login" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex items-end justify-between">
        <div>
          <p className="eyebrow">Collection</p>
          <h1 className="display mt-2 text-[42px] leading-none text-bone">Playlists</h1>
        </div>
        <button className="btn btn-primary" onClick={() => setOpen(true)}>
          <IconPlus size={14} /> New playlist
        </button>
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : data?.playlists.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.playlists.map((playlist) => (
              <Link
                key={playlist.id}
                href={`/playlists/${playlist.id}`}
                className="group flex items-center gap-3 rounded-[5px] border border-white/8 bg-surface/40 p-3 transition-colors hover:border-white/16"
              >
                <Cover era={playlist.name} cover={playlist.coverPath} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-bone">{playlist.name}</p>
                  <p className="truncate text-[10.5px] text-muted">
                    {playlist.smartRules ? "Smart · updates itself" : `${playlist.trackCount} songs`} · {playlist.isPublic ? "Public" : "Private"}
                  </p>
                  {playlist.description ? <p className="mt-0.5 line-clamp-1 text-[10.5px] text-faint">{playlist.description}</p> : null}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No playlists yet"
            body="Create a normal playlist and add songs from any row menu, or build a smart playlist that fills itself from rules."
            action={
              <button className="btn btn-sm" onClick={() => setOpen(true)}>
                Create your first playlist
              </button>
            }
          />
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="New playlist">
        <div className="space-y-3">
          <label className="field">
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Late night WLR" maxLength={80} />
          </label>
          <label className="field">
            Description
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
          </label>
          <label className="flex items-center gap-2 text-[12px] text-muted">
            <input type="checkbox" checked={smart} onChange={(e) => setSmart(e.target.checked)} />
            Smart playlist (fills from rules, no manual songs)
          </label>
          {smart ? (
            <div className="grid gap-3 rounded-[4px] border border-white/8 p-3 sm:grid-cols-3">
              <label className="field">
                Era
                <select value={eraId} onChange={(e) => setEraId(e.target.value)}>
                  <option value="">Any</option>
                  {(eras?.eras ?? []).map((era) => (
                    <option key={era.id} value={era.id}>
                      {era.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Quality
                <select value={quality} onChange={(e) => setQuality(e.target.value)}>
                  <option value="">Any</option>
                  <option value="Lossless">Lossless</option>
                  <option value="CD Quality">CD Quality</option>
                  <option value="High Quality">High Quality</option>
                </select>
              </label>
              <label className="field">
                Tag
                <select value={tag} onChange={(e) => setTag(e.target.value)}>
                  <option value="">Any</option>
                  <option value="Full Song">Full Song</option>
                  <option value="Snippet">Snippet</option>
                  <option value="Demo">Demo</option>
                  <option value="High Quality">High Quality</option>
                  <option value="Unreleased">Unreleased</option>
                </select>
              </label>
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button className="btn btn-sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => void create()} disabled={!name.trim()}>
              Create
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
