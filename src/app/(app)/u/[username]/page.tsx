"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, useToast } from "@/components/providers";
import { apiSafe } from "@/lib/client/api";
import { Cover, EmptyState, RoleBadge, Skeleton, Tag } from "@/components/ui/primitives";

interface ProfileResponse {
  profile: {
    id: number;
    username: string;
    displayName: string | null;
    avatar: string | null;
    bio: string;
    role: string;
    createdAt: string;
    isSelf: boolean;
    following: boolean;
  };
  stats: { likes: number; playlists: number; followers: number; following: number };
  topEras: { name: string; accent: string; minutes: number }[];
  playlists: { id: number; name: string; description: string; cover_path: string | null; n: number }[];
  activity: { title: string; era: string; played_at: string }[];
  badges: { key: string; label: string; earned: boolean }[];
}

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { me } = useAuth();
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<ProfileResponse>(`/api/u/${username}`, [username]);

  if (loading) return <div className="p-8"><Skeleton className="h-32 w-full" /></div>;
  if (!data) {
    return (
      <div className="px-4 py-16 md:px-8">
        <EmptyState title="Profile unavailable" body={error ?? "This profile is private or does not exist."} />
      </div>
    );
  }

  const { profile, stats, topEras, playlists, activity, badges } = data;
  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex flex-col gap-5 md:flex-row md:items-end">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-surface-2 text-[28px] uppercase text-muted">
          {profile.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            profile.username.slice(0, 1)
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Profile</p>
          <h1 className="display mt-1.5 text-[38px] leading-none text-bone">{profile.displayName || profile.username}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
            @{profile.username} <RoleBadge role={profile.role as never} /> · joined {new Date(profile.createdAt).toLocaleDateString()}
          </p>
          {profile.bio ? <p className="mt-2 max-w-[70ch] text-[12px] text-muted">{profile.bio}</p> : null}
          <div className="mt-3 flex flex-wrap gap-4 text-[11.5px] text-muted">
            <span>
              <span className="text-bone num">{stats.likes}</span> liked
            </span>
            <span>
              <span className="text-bone num">{stats.playlists}</span> public playlists
            </span>
            <span>
              <span className="text-bone num">{stats.followers}</span> followers
            </span>
            <span>
              <span className="text-bone num">{stats.following}</span> following
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          {profile.isSelf ? (
            <Link href="/settings" className="btn btn-sm">
              Edit profile
            </Link>
          ) : me ? (
            <button
              className="btn btn-sm"
              onClick={async () => {
                const res = await apiSafe<{ following: boolean }>("/api/follow", { method: "POST", json: { userId: profile.id } });
                if (res) {
                  toast(res.following ? "Following." : "Unfollowed.", "success");
                  reload();
                }
              }}
            >
              {profile.following ? "Unfollow" : "Follow"}
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <section>
            <p className="eyebrow mb-2">Public playlists</p>
            {playlists.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {playlists.map((playlist) => (
                  <Link key={playlist.id} href={`/playlists/${playlist.id}`} className="flex items-center gap-2 rounded border border-white/8 p-2 hover:border-white/16">
                    <Cover era={playlist.name} cover={playlist.cover_path} size="xs" />
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] text-bone">{playlist.name}</span>
                      <span className="block text-[10px] text-muted">{playlist.n} songs</span>
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-[11.5px] text-muted">No public playlists.</p>
            )}
          </section>

          <section>
            <p className="eyebrow mb-2">Listening activity</p>
            {activity.length ? (
              <div className="space-y-1">
                {activity.map((row, i) => (
                  <div key={i} className="flex items-center gap-2 border-b border-white/5 py-1 text-[11.5px] last:border-0">
                    <span className="truncate text-bone">{row.title}</span>
                    <span className="text-faint">·</span>
                    <span className="truncate text-muted">{row.era}</span>
                    <span className="ml-auto text-[10px] text-faint">{new Date(row.played_at).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11.5px] text-muted">Listening activity is private for this user.</p>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-[5px] border border-white/8 p-4">
            <p className="eyebrow mb-2">Top eras</p>
            {topEras.length ? (
              topEras.map((era) => (
                <div key={era.name} className="mb-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted">{era.name}</span>
                    <span className="text-faint num">{era.minutes} min</span>
                  </div>
                  <div className="mt-1 h-1 rounded bg-white/10">
                    <div className="h-full rounded" style={{ width: `${Math.min(100, (era.minutes / (topEras[0].minutes || 1)) * 100)}%`, background: era.accent }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-[11px] text-muted">Not enough listening yet.</p>
            )}
          </div>
          <div className="rounded-[5px] border border-white/8 p-4">
            <p className="eyebrow mb-2">Badges</p>
            <div className="flex flex-wrap gap-1.5">
              {badges.map((badge) => (
                <Tag key={badge.key} tone={badge.earned ? "moss" : "default"}>
                  {badge.label}
                </Tag>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
