"use client";

import Link from "next/link";
import { useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, usePlayer } from "@/components/providers";
import type { EraSummary, PlaylistSummary, Track } from "@/lib/types";
import { TrackList } from "@/components/tracks";
import { EraCard } from "@/components/cards";
import { Cover, EmptyState, SectionHeader, Skeleton, Tabs } from "@/components/ui/primitives";
import { IconPlay } from "@/components/ui/icons";

export default function LibraryPage() {
  const { me } = useAuth();
  const player = usePlayer();
  const [tab, setTab] = useState("recent");
  const { data: recent } = useFetch<{ recentlyPlayed: Track[] }>(me ? "/api/home" : "/api/tracks?limit=1", [me?.id]);
  const { data: likes } = useFetch<{ tracks: Track[] }>(me ? "/api/tracks?liked=1&limit=100" : null, [me?.id]);
  const { data: eras } = useFetch<{ eras: EraSummary[] }>("/api/eras");
  const { data: playlists } = useFetch<{ playlists: PlaylistSummary[] }>(me ? "/api/playlists" : null, [me?.id]);

  const likedTracks = likes?.tracks ?? [];

  if (!me) {
    return (
      <div className="px-4 py-8 md:px-8">
        <p className="eyebrow">Your Library</p>
        <h1 className="display mt-2 text-[42px] leading-none text-bone">Library</h1>
        <div className="mt-6">
          <EmptyState
            title="Sign in to build a library"
            body="Liked songs, playlists, saved mixes, favorite eras and listening history sync across devices. Guest listening still works."
            action={
              <div className="flex gap-2">
                <Link href="/login" className="btn btn-primary btn-sm">
                  Sign in
                </Link>
                <Link href="/register" className="btn btn-sm">
                  Create account
                </Link>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow">Your Library</p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone">Library</h1>

      <div className="mt-5">
        <Tabs
          tabs={[
            { key: "recent", label: "Recently played" },
            { key: "liked", label: "Liked", count: likedTracks.length },
            { key: "eras", label: "Eras", count: eras?.eras.length },
            { key: "playlists", label: "Playlists", count: playlists?.playlists.length },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      <div className="mt-6">
        {tab === "recent" ? (
          recent?.recentlyPlayed?.length ? (
            <TrackList tracks={recent.recentlyPlayed} label="Recently played" />
          ) : (
            <EmptyState title="Nothing played yet" body="Your recent listens appear here. Start with an era from the catalogue." />
          )
        ) : null}

        {tab === "liked" ? (
          likedTracks.length ? (
            <div className="rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
              <TrackList tracks={likedTracks} label="Liked Songs" virtualize height={560} />
            </div>
          ) : (
            <EmptyState title="No liked songs" body="Use the heart on any track to save it. Liked songs sync to your account." />
          )
        ) : null}

        {tab === "eras" ? (
          <>
            <SectionHeader title="All eras" subtitle="Pick what to keep in rotation" href="/eras" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {(eras?.eras ?? []).map((era) => (
                <EraCard key={era.id} era={era} size="lg" />
              ))}
            </div>
          </>
        ) : null}

        {tab === "playlists" ? (
          playlists?.playlists.length ? (
            <div className="space-y-1">
              {playlists.playlists.map((playlist) => (
                <Link
                  key={playlist.id}
                  href={`/playlists/${playlist.id}`}
                  className="row-hover flex items-center gap-3 rounded px-2 py-2"
                >
                  <Cover era={playlist.name} cover={playlist.coverPath} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] text-bone">{playlist.name}</p>
                    <p className="text-[10.5px] text-muted">
                      {playlist.smartRules ? "Smart playlist" : `${playlist.trackCount} songs`} {playlist.isPublic ? "· Public" : "· Private"}
                    </p>
                  </div>
                  <IconPlay size={13} className="text-faint" />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No playlists yet"
              body="Build playlists from any track menu, or create a smart playlist that updates itself."
              action={
                <Link href="/playlists" className="btn btn-sm">
                  Create a playlist
                </Link>
              }
            />
          )
        ) : null}
      </div>

      <p className="mt-8 text-[10.5px] text-faint">
        Guest mode keeps likes out of the database. Sign in to sync. Playback continues while you browse.
      </p>
      {player.current ? (
        <p className="mt-2 text-[10.5px] text-muted">
          Now playing: {player.current.title} · {player.current.eraName}
        </p>
      ) : null}
    </div>
  );
}
