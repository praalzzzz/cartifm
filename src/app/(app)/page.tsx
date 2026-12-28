"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePlayer, useAuth } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import type { Track } from "@/lib/types";
import { useFetch } from "@/lib/client/hooks";
import type { HomeData } from "@/lib/types";
import { CompactTrackCard, EraCard, MixCard } from "@/components/cards";
import { TrackList } from "@/components/tracks";
import { Cover, EmptyState, SectionHeader, Skeleton, Tag, formatDuration, formatLongDuration } from "@/components/ui/primitives";
import { IconPlay, IconShuffle, IconSpark } from "@/components/ui/icons";
import { RoleBadge } from "@/components/ui/primitives";

export default function HomePage() {
  const { data, loading, error, reload } = useFetch<HomeData>("/api/home");
  const player = usePlayer();
  const { me } = useAuth();
  const openedRef = useRef(false);

  /* Open a shared link like /?track=743 and start that song. */
  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    const id = Number(new URLSearchParams(window.location.search).get("track"));
    if (!Number.isFinite(id) || id <= 0) return;
    window.history.replaceState({}, "", window.location.pathname);
    void apiSafe<{ track: Track }>(`/api/tracks/${id}`).then((res) => {
      if (res?.track) void player.playQueue([res.track], 0, "Shared link");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error && !data) return <HomeError onRetry={reload} />;
  if (loading || !data) return <HomeSkeleton />;

  const featured = data.favoriteEras[0];
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 5 ? "Late night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const playingLabel = player.current ? player.current.eraName : null;

  return (
    <div>
      {/* hero */}
      <section className="relative overflow-hidden border-b border-white/8">
        <div className="ambient" style={{ ["--ambient" as string]: hexToRgb(featured?.accent ?? "#d9482b") }} />
        <div className="relative z-10 px-4 pb-8 pt-8 md:px-8 md:pb-10 md:pt-12">
          <p className="eyebrow">{me ? `${greeting}, ${me.displayName || me.username}` : "The Playboi Carti archive"}</p>
          <div className="mt-4 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-[640px]">
              <h1 className="display text-[46px] leading-[0.92] text-bone md:text-[64px]">
                Every era.
                <br />
                Every version.
                <br />
                <span className="text-accent">One vault.</span>
              </h1>
              <p className="mt-4 max-w-[52ch] text-[12.5px] leading-relaxed text-muted">
                {data.trending.length > 0
                  ? "Synced from the community trackers, with streamable audio where the source allows it."
                  : "The catalogue is synced from the community trackers. Audio plays here when the source allows it."}
              </p>
              {playingLabel ? (
                <p className="mt-3 text-[11.5px] text-faint">
                  Playing from <span className="text-bone">{playingLabel}</span>
                </p>
              ) : null}
            </div>

            {featured ? (
              <div className="flex w-full items-center gap-4 rounded-[6px] border border-white/10 bg-black/30 p-3 backdrop-blur md:w-[400px]">
                <Cover era={featured.name} cover={featured.cover} accent={featured.accent} size="lg" className="!h-[92px] !w-[92px]" />
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">Your most played era</p>
                  <p className="mt-1 truncate text-[15px] font-medium text-bone">{featured.name}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">
                    {featured.trackCount} recordings · {featured.playableCount} playable
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <Link href={`/eras/${featured.slug}`} className="btn btn-primary btn-sm">
                      <IconPlay size={12} /> Open era
                    </Link>
                    {data.djPicks.length ? (
                      <button className="btn btn-sm" onClick={() => void player.playQueue(data.djPicks, 0, "DJ picks")}>
                        <IconShuffle size={12} /> Quick mix
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-muted">
            <span>
              <span className="text-bone num">{data.stats.minutesThisWeek}</span> min this week
            </span>
            <span>
              <span className="text-bone num">{data.stats.playsThisWeek}</span> plays
            </span>
            <span>
              <span className="text-bone num">{data.stats.streakDays}</span> day streak
            </span>
            <Link href="/stats" className="text-bone underline decoration-white/20 underline-offset-4 hover:decoration-accent">
              Listening statistics
            </Link>
            <a
              href="https://cartivault.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-bone transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:bg-accent/10"
            >
              Open CartiVault ↗
            </a>
          </div>
        </div>
      </section>

      <div className="space-y-9 px-4 py-7 md:px-8">
        {/* quick access tiles, like the top of Spotify */}
        <section className="stagger grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {data.favoriteEras.slice(0, 6).map((era) => (
            <Link
              key={era.id}
              href={`/eras/${era.slug}`}
              className="tile group flex items-center gap-3 overflow-hidden pr-3"
            >
              <Cover era={era.name} cover={era.cover} accent={era.accent} className="!h-[56px] !w-[56px] !rounded-none" size="sm" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-bone">{era.name}</span>
              <span className="play-fab h-9 w-9 opacity-0 transition-opacity group-hover:opacity-100">
                <IconPlay size={13} />
              </span>
            </Link>
          ))}
        </section>

        {data.continueListening ? (
          <section>
            <SectionHeader title="Continue listening" subtitle={`${formatDuration(data.continueListening.positionMs / 1000)} in`} />
            <button
              className="group flex w-full items-center gap-3 rounded-[5px] border border-white/8 bg-surface/50 p-3 text-left transition-colors hover:border-white/15"
              onClick={() =>
                void player.playQueue(
                  [data.continueListening!.track, ...data.recentlyPlayed.filter((t) => t.id !== data.continueListening!.track.id)],
                  0,
                  "Continue listening",
                )
              }
            >
              <Cover era={data.continueListening.track.eraName} cover={data.continueListening.track.cover} accent={data.continueListening.track.accent} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-bone">{data.continueListening.track.title}</p>
                <p className="truncate text-[10.5px] text-muted">
                  {data.continueListening.track.eraName} · {data.continueListening.track.versionLabel ?? "Original"}
                </p>
              </div>
              <span className="play-fab h-9 w-9">
                <IconPlay size={14} />
              </span>
            </button>
          </section>
        ) : null}

        {data.recentlyPlayed.length ? (
          <section>
            <SectionHeader title="Recently played" href="/library" />
            <div className="rail stagger">
              {data.recentlyPlayed.map((track) => (
                <CompactTrackCard key={track.id} track={track} />
              ))}
            </div>
          </section>
        ) : null}

        <section>
          <SectionHeader
            title="Your favorite eras"
            subtitle={me ? "Based on what you finish" : "Most complete eras in the vault"}
            href="/eras"
          />
          <div className="rail stagger">
            {data.favoriteEras.map((era) => (
              <EraCard key={era.id} era={era} />
            ))}
          </div>
        </section>

        {data.dailyMixes.length ? (
          <section>
            <SectionHeader title="Daily mixes" subtitle="Era-based rotations from your listening" />
            <div className="rail">
              {data.dailyMixes.map((mix) => (
                <MixCard key={mix.key} title={mix.title} subtitle={mix.subtitle} tracks={mix.tracks} accent={mix.accent} label="Daily" />
              ))}
            </div>
          </section>
        ) : null}

        {data.madeForYou.length ? (
          <section>
            <SectionHeader title="Made for you" subtitle="Recommendations from your plays, likes and skips" />
            <div className="rail">
              {data.madeForYou.map((mix) => (
                <MixCard key={mix.key} title={mix.title} subtitle={mix.subtitle} tracks={mix.tracks} accent={mix.accent} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="rounded-[6px] border border-white/10 bg-surface/40 p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow flex items-center gap-1.5">
                  <IconSpark size={11} /> AI DJ
                </p>
                <h2 className="display mt-1.5 text-[26px] text-bone">
                  {data.djPicks[0]?.eraName ? `${data.djPicks[0].eraName} session` : "Open the DJ"}
                </h2>
                <p className="mt-1 text-[11.5px] text-muted">
                  {data.stats.playsThisWeek > 0
                    ? "Built from your last week of listening, skips included."
                    : "Start listening and the DJ learns your eras, versions and skips."}
                </p>
              </div>
              <Link href="/dj" className="btn btn-sm">
                Open DJ
              </Link>
            </div>
            <div className="mt-4 space-y-0.5">
              {data.djPicks.slice(0, 3).map((track) => (
                <button
                  key={track.id}
                  className="row-hover flex w-full items-center gap-2 rounded px-1 py-1.5 text-left"
                  onClick={() => void player.playQueue(data.djPicks, data.djPicks.indexOf(track), "AI DJ")}
                >
                  <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-bone">{track.title}</span>
                    <span className="block truncate text-[10px] text-muted">{track.eraName}</span>
                  </span>
                  <span className="text-[10px] text-faint num">{formatDuration(track.durationSec)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[6px] border border-white/10 bg-surface/40 p-5">
            <div className="flex items-center justify-between">
              <p className="eyebrow">Announcements</p>
              <Link href="/announcements" className="text-[11px] text-muted hover:text-bone">
                All
              </Link>
            </div>
            {data.announcements.length ? (
              <div className="mt-3 space-y-3">
                {data.announcements.slice(0, 3).map((item) => (
                  <Link key={item.id} href={`/announcements/${item.id}`} className="block rounded border border-white/8 p-3 transition-colors hover:border-white/16">
                    <div className="flex items-center gap-2">
                      <Tag tone={item.priority === "critical" || item.priority === "high" ? "accent" : "gold"}>{item.category}</Tag>
                      {item.pinned ? <Tag>Pinned</Tag> : null}
                    </div>
                    <p className="mt-1.5 text-[12.5px] text-bone">{item.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{item.body}</p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-[10px] text-faint">
                      {item.authorName} <RoleBadge role={item.authorRole} /> · {new Date(item.publishAt).toLocaleDateString()}
                    </p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[11.5px] text-muted">No announcements yet. Admins and announcers can publish from the admin dashboard.</p>
            )}
          </div>
        </section>

        {data.newFromTrackers.length ? (
          <section>
            <SectionHeader title="New from trackers" subtitle="Most recent adds and leak dates" href="/search?sort=added" />
            <div className="rail">
              {data.newFromTrackers.slice(0, 10).map((track) => (
                <CompactTrackCard key={track.id} track={track} />
              ))}
            </div>
          </section>
        ) : null}

        {data.trending.length ? (
          <section>
            <SectionHeader title="Trending in the vault" subtitle="Most played recordings on this deployment" href="/stats" />
            <div className="rounded-[5px] border border-white/8 bg-surface/30 px-2 py-1">
              <TrackList tracks={data.trending.slice(0, 8)} label="Trending" />
            </div>
          </section>
        ) : null}

        {data.discover.length ? (
          <section>
            <SectionHeader title="Discover something new" subtitle="Unheard recordings that fit your taste" href="/search" />
            <div className="rail">
              {data.discover.map((track) => (
                <CompactTrackCard key={track.id} track={track} />
              ))}
            </div>
          </section>
        ) : null}

        {data.mostPlayed.length ? (
          <section>
            <SectionHeader title="Your most played" subtitle="From your own listening history" href="/stats" />
            <div className="rounded-[5px] border border-white/8 bg-surface/30 px-2 py-1">
              <TrackList tracks={data.mostPlayed.slice(0, 6)} label="Most played" />
            </div>
          </section>
        ) : (
          <EmptyState
            title="Your history starts here"
            body="Play something and this page becomes personal: continue listening, your eras, daily mixes and most played songs all come from what you actually hear."
          />
        )}

        <footer className="border-t border-white/8 pt-5 text-[10.5px] leading-relaxed text-faint">
          <p>
            Audio is streamed from external sources. CARTIFM does not host or permanently store externally streamed audio. Recordings without a
            playable source are marked instead of faked.
          </p>
          <p className="mt-1">
            Metadata comes from the community trackers, including leaks and unreleased material. Support the official releases.
          </p>
        </footer>
      </div>
    </div>
  );
}

function HomeError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="mx-auto flex max-w-[520px] flex-col items-start px-4 py-16 md:px-8">
      <p className="eyebrow">Archive offline</p>
      <h1 className="display mt-2 text-[34px] leading-none text-bone">The vault did not load</h1>
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
        The server could not read the catalogue. This is a server problem, not your account. Try again, or check the server log.
      </p>
      <button className="btn btn-primary mt-5" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="px-4 py-8 md:px-8">
      <Skeleton className="h-3 w-32" />
      <Skeleton className="mt-4 h-24 w-[70%]" />
      <Skeleton className="mt-3 h-3 w-[40%]" />
      <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i}>
            <Skeleton className="aspect-square w-full" />
            <Skeleton className="mt-2 h-3 w-3/4" />
            <Skeleton className="mt-1.5 h-2.5 w-1/2" />
          </div>
        ))}
      </div>
      <div className="mt-8 space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    </div>
  );
}

function hexToRgb(hex: string): string {
  const clean = hex.replace("#", "");
  const num = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  if (Number.isNaN(num)) return "217 72 43";
  return `${(num >> 16) & 255} ${(num >> 8) & 255} ${num & 255}`;
}

