"use client";

import { useFetch } from "@/lib/client/hooks";
import { useAuth, usePlayer } from "@/components/providers";
import type { Track } from "@/lib/types";
import { TrackList } from "@/components/tracks";
import { EmptyState, Skeleton, formatLongDuration } from "@/components/ui/primitives";
import { IconPlay, IconShuffle } from "@/components/ui/icons";
import Link from "next/link";

export default function LikedPage() {
  const { me, loading: authLoading } = useAuth();
  const player = usePlayer();
  const { data, loading } = useFetch<{ tracks: Track[]; total: number }>(me ? "/api/tracks?liked=1&limit=200&sort=title" : null, [me?.id]);
  const tracks = data?.tracks ?? [];
  const duration = tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0);

  if (!authLoading && !me) {
    return (
      <div className="px-4 py-16 md:px-8">
        <EmptyState
          title="Sign in to keep Liked Songs"
          body="Liked Songs sync across your devices once you sign in. Browsing and playback still work as a guest."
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
    <div>
      <section className="border-b border-white/8 bg-gradient-to-b from-accent/10 to-transparent px-4 pb-7 pt-8 md:px-8">
        <p className="eyebrow">Collection</p>
        <h1 className="display mt-2 text-[42px] leading-none text-bone md:text-[54px]">Liked Songs</h1>
        <p className="mt-2 text-[11.5px] text-muted">
          {tracks.length} songs {duration ? `· ${formatLongDuration(duration)}` : ""}
        </p>
        <div className="mt-4 flex gap-2">
          <button className="btn btn-primary" disabled={!tracks.length} onClick={() => void player.playQueue(tracks, 0, "Liked Songs")}>
            <IconPlay size={13} /> Play
          </button>
          <button
            className="btn"
            disabled={!tracks.length}
            onClick={() => {
              player.setShuffle(true);
              void player.playQueue([...tracks].sort(() => Math.random() - 0.5), 0, "Liked Songs");
            }}
          >
            <IconShuffle size={13} /> Shuffle
          </button>
        </div>
      </section>

      <div className="px-4 py-6 md:px-8">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : tracks.length ? (
          <div className="rounded-[5px] border border-white/8 bg-surface/25 px-1 py-1">
            <TrackList tracks={tracks} label="Liked Songs" virtualize height={640} />
          </div>
        ) : (
          <EmptyState title="No liked songs yet" body="Use the heart on any song row or in the player to save it here." />
        )}
      </div>
    </div>
  );
}
