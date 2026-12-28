"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth, usePlayer, useToast } from "@/components/providers";
import { AudioPanel, Toggle } from "@/components/player/AudioPanel";
import { apiSafe } from "@/lib/client/api";
import { useFetch } from "@/lib/client/hooks";
import { Tabs } from "@/components/ui/primitives";
import { IconLink } from "@/components/ui/icons";
import { setSfxEnabled, sfxEnabled } from "@/components/ui/sfx";

interface LastfmStatus {
  configured: boolean;
  connected: boolean;
  enabled: boolean;
  username: string | null;
  authUrl: string | null;
  history: { id: number; title: string; era: string; played_at: string; status: string }[];
}

const TABS = [
  { key: "audio", label: "Audio" },
  { key: "account", label: "Account" },
  { key: "integrations", label: "Integrations" },
  { key: "appearance", label: "Appearance" },
  { key: "privacy", label: "Privacy" },
  { key: "files", label: "Downloads & files" },
];

export default function SettingsPage() {
  const { me, refresh, logout } = useAuth();
  const { toast } = useToast();
  const player = usePlayer();
  const [tab, setTab] = useState("audio");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [privacy, setPrivacy] = useState<Record<string, boolean>>({});
  const [theme, setTheme] = useState("dark");
  const [accent, setAccent] = useState("#e8452c");
  const { data: lastfm, reload: reloadLastfm } = useFetch<LastfmStatus>(me ? "/api/integrations/lastfm" : null, [me?.id]);
  const [deletePassword, setDeletePassword] = useState("");
  const [localFiles, setLocalFiles] = useState<{ name: string; size: number; url: string }[]>([]);
  const [discordClientId, setDiscordClientId] = useState("1586857258476765287");
  const [sfx, setSfx] = useState(true);
  const [discordStatus, setDiscordStatus] = useState<{ connected: boolean; error: string | null; enabled: boolean } | null>(null);

  useEffect(() => {
    setSfx(sfxEnabled());
    setDiscordClientId(localStorage.getItem("cv:discord-client-id") || "1586857258476765287");
    const load = () => {
      void apiSafe<{ enabled: boolean; discord: { connected: boolean; error: string | null } }>("/api/desktop/presence").then((res) => {
        if (res) setDiscordStatus({ connected: res.discord.connected, error: res.discord.error, enabled: res.enabled });
      });
    };
    load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName ?? me.username);
    setBio(me.bio ?? "");
    setPrivacy(me.privacy ?? {});
  }, [me]);

  useEffect(() => {
    const stored = localStorage.getItem("cv:appearance");
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as { theme: string; accent: string };
        setTheme(parsed.theme);
        setAccent(parsed.accent);
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty("--color-accent", accent);
    localStorage.setItem("cv:appearance", JSON.stringify({ theme, accent }));
  }, [theme, accent]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (params.get("lastfm") && token) {
      void apiSafe("/api/integrations/lastfm", { method: "POST", json: { token } }).then((res) => {
        if (res) {
          toast("Last.fm connected.", "success");
          reloadLastfm();
        } else {
          toast("Last.fm connection failed.", "error");
        }
        window.history.replaceState({}, "", "/settings");
      });
    }
  }, [reloadLastfm, toast]);

  const saveProfile = async () => {
    const res = await apiSafe("/api/auth/profile", { method: "PATCH", json: { displayName, bio, privacy } });
    if (res) {
      toast("Profile saved.", "success");
      void refresh();
    } else toast("Could not save the profile.", "error");
  };

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow">Preferences</p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone">Settings</h1>

      <div className="mt-5 max-w-[1000px]">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
      </div>

      <div className="mt-6 max-w-[1000px]">
        {tab === "audio" ? (
          <div className="space-y-6">
            <AudioPanel />
            <div className="rounded-[5px] border border-white/8 p-4 text-[11px] leading-relaxed text-muted">
              Settings save in this browser. Sign in to keep custom EQ presets across devices. Every control changes real audio processing: a 10-band
              equaliser, bass shelf, limiter, reverb, playback rate with optional pitch change and crossfade between two decks.
            </div>
          </div>
        ) : null}

        {tab === "account" ? (
          !me ? (
            <div className="rounded-[5px] border border-white/8 p-5">
              <p className="text-[13px] text-bone">You are browsing as a guest.</p>
              <p className="mt-1 text-[11.5px] text-muted">Create an account to sync likes, playlists, history and settings.</p>
              <div className="mt-3 flex gap-2">
                <Link href="/login" className="btn btn-primary btn-sm">
                  Sign in
                </Link>
                <Link href="/register" className="btn btn-sm">
                  Create account
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-[5px] border border-white/8 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[13px] text-bone">{me.username}</p>
                    <p className="text-[11px] text-muted">
                      {me.email ?? "No email on file"} · {me.role} · member since {new Date(me.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Link href={`/u/${me.username}`} className="btn btn-sm">
                    View profile
                  </Link>
                </div>
              </div>

              <div className="grid gap-3 rounded-[5px] border border-white/8 p-4 sm:grid-cols-2">
                <label className="field">
                  Display name
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
                </label>
                <label className="field">
                  Bio
                  <input value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} placeholder="WLR V2 defender" />
                </label>
                <label className="field sm:col-span-2">
                  Profile picture URL
                  <input
                    defaultValue={me.avatar ?? ""}
                    onBlur={async (e) => {
                      const avatar = e.target.value.trim();
                      if (avatar === (me.avatar ?? "")) return;
                      const done = await apiSafe("/api/auth/profile", { method: "PATCH", json: { avatar } });
                      if (done) {
                        toast("Avatar updated.", "success");
                        void refresh();
                      }
                    }}
                    placeholder="https://…"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    className="mt-2 text-[11px] text-muted"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 2 * 1024 * 1024) {
                        toast("Image must be under 2 MB.", "error");
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = async () => {
                        const dataUrl = String(reader.result ?? "");
                        const done = await apiSafe("/api/auth/profile", { method: "PATCH", json: { avatar: dataUrl } });
                        if (done) {
                          toast("Profile picture updated.", "success");
                          void refresh();
                        } else toast("Could not update the picture.", "error");
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <div className="sm:col-span-2">
                  <button className="btn btn-primary btn-sm" onClick={() => void saveProfile()}>
                    Save profile
                  </button>
                </div>
              </div>

              <div className="rounded-[5px] border border-white/8 p-4">
                <p className="eyebrow mb-2">Your data</p>
                <div className="flex flex-wrap gap-2">
                  <a href="/api/auth/export" className="btn btn-sm" download>
                    Export my data
                  </a>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      await logout();
                      window.location.href = "/";
                    }}
                  >
                    Sign out
                  </button>
                </div>
                <div className="mt-4 border-t border-white/8 pt-3">
                  <p className="eyebrow mb-2 text-accent">Delete account</p>
                  <p className="mb-2 text-[11px] text-muted">This removes your account, likes, playlists, history and integrations. It cannot be undone.</p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Password to confirm"
                      className="!max-w-[240px]"
                    />
                    <button
                      className="btn btn-sm text-accent"
                      disabled={!deletePassword}
                      onClick={async () => {
                        const res = await apiSafe("/api/auth/delete", { method: "POST", json: { password: deletePassword } });
                        if (res) window.location.href = "/";
                        else toast("Password does not match.", "error");
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        ) : null}

        {tab === "integrations" ? (
          <div className="space-y-4">
            <div className="rounded-[5px] border border-white/8 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] text-bone">Last.fm</p>
                  <p className="mt-1 max-w-[60ch] text-[11px] leading-relaxed text-muted">
                    Scrobbles start after 30 seconds of playback or when a track completes. Duplicates are blocked by a unique key per play, and failed
                    scrobbles retry later.
                  </p>
                </div>
                {me ? (
                  lastfm?.connected ? (
                    <div className="flex flex-wrap gap-2">
                      <span className="tag tag-moss">{lastfm.username}</span>
                      <button
                        className="btn btn-sm"
                        onClick={async () => {
                          await apiSafe("/api/integrations/lastfm", { method: "PATCH", json: { enabled: !lastfm.enabled } });
                          reloadLastfm();
                        }}
                      >
                        {lastfm.enabled ? "Disable scrobbling" : "Enable scrobbling"}
                      </button>
                      <button
                        className="btn btn-sm text-accent"
                        onClick={async () => {
                          await apiSafe("/api/integrations/lastfm", { method: "DELETE" });
                          reloadLastfm();
                          toast("Last.fm disconnected.", "success");
                        }}
                      >
                        Disconnect
                      </button>
                    </div>
                  ) : lastfm?.configured && lastfm.authUrl ? (
                    <a href={lastfm.authUrl} className="btn btn-primary btn-sm">
                      <IconLink size={12} /> Connect Last.fm
                    </a>
                  ) : (
                    <span className="tag">Server keys missing</span>
                  )
                ) : (
                  <Link href="/login" className="btn btn-sm">
                    Sign in to connect
                  </Link>
                )}
              </div>
              {!lastfm?.configured ? (
                <p className="mt-3 rounded-[4px] border border-white/8 bg-surface-2/50 p-2.5 text-[10.5px] leading-relaxed text-faint">
                  Set LASTFM_API_KEY and LASTFM_API_SECRET in .env.local, then restart. Create the API account at last.fm/api/account/create and use{" "}
                  {typeof window !== "undefined" ? window.location.origin : ""}
                  /settings?lastfm=1 as the callback URL.
                </p>
              ) : null}
              {lastfm?.connected && lastfm.history.length ? (
                <div className="mt-3 space-y-1">
                  <p className="eyebrow mb-1">Recent scrobbles</p>
                  {lastfm.history.slice(0, 8).map((row) => (
                    <div key={row.id} className="flex items-center gap-2 text-[11px] text-muted">
                      <span className="truncate">{row.title}</span>
                      <span className="text-faint">·</span>
                      <span className="truncate text-faint">{row.era}</span>
                      <span className="ml-auto tag">{row.status}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="rounded-[5px] border border-white/8 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] text-bone">Discord Rich Presence</p>
                  <p className="mt-1 max-w-[62ch] text-[11px] leading-relaxed text-muted">
                    Works in the CARTIFM desktop app. Paste a Discord application ID from the Discord Developer Portal (Rich Presence → Art Assets is optional).
                    The desktop app connects to your running Discord client and shows what you are listening to.
                  </p>
                </div>
                {me ? (
                  <Toggle
                    checked={Boolean(privacy.discordRpc)}
                    label=""
                    onChange={async (v) => {
                      const next = { ...privacy, discordRpc: v };
                      setPrivacy(next);
                      const done = await apiSafe("/api/auth/profile", { method: "PATCH", json: { privacy: next } });
                      if (done) {
                        toast(v ? "Discord Rich Presence enabled." : "Discord Rich Presence disabled.", "success");
                        void refresh();
                      }
                    }}
                  />
                ) : (
                  <Link href="/login" className="btn btn-sm">
                    Sign in to enable
                  </Link>
                )}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,260px)_1fr]">
                <label className="field">
                  Discord application ID
                  <input
                    value={discordClientId}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^0-9]/g, "").slice(0, 24);
                      setDiscordClientId(value);
                      localStorage.setItem("cv:discord-client-id", value);
                    }}
                    placeholder="1586857258476765287"
                    inputMode="numeric"
                  />
                </label>
                <div className="flex items-end">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {discordStatus?.connected ? (
                      <span className="tag tag-moss">Connected to Discord</span>
                    ) : discordStatus?.error ? (
                      <span className="tag tag-gold">{discordStatus.error}</span>
                    ) : (
                      <span className="tag">Desktop app only</span>
                    )}
                    <span className="text-faint">
                      {privacy.discordRpc ? "Presence is on." : "Presence is off."} The ID is stored on this device and read by the desktop shell.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-[5px] border border-white/8 p-4 text-[11px] leading-relaxed text-muted">
              <p className="text-bone">ListenBrainz, MusicBrainz and Spotify export</p>
              <p className="mt-1">
                The scrobble queue uses a generic payload, so a ListenBrainz token can reuse it. Playlist export creates a JSON file that you can import
                into Spotify local files. Spotify does not accept direct playlist uploads.
              </p>
            </div>
          </div>
        ) : null}

        {tab === "appearance" ? (
          <div className="space-y-4 rounded-[5px] border border-white/8 p-4">
            <div>
              <p className="eyebrow mb-2">Theme</p>
              <div className="flex gap-2">
                <button className="chip" data-active={theme === "dark"} onClick={() => setTheme("dark")}>
                  Dark
                </button>
                <button className="chip" data-active={theme === "light"} onClick={() => setTheme("light")}>
                  Light
                </button>
              </div>
            </div>
            <div>
              <p className="eyebrow mb-2">Accent</p>
              <div className="flex flex-wrap gap-2">
                {["#e8452c", "#c8a25a", "#7f9a86", "#8c6bb1", "#4f7fa6", "#b05c6e"].map((color) => (
                  <button
                    key={color}
                    onClick={() => setAccent(color)}
                    className="h-8 w-8 rounded-full border-2"
                    style={{ background: color, borderColor: accent === color ? "#ecebe6" : "transparent" }}
                    aria-label={`Accent ${color}`}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="eyebrow mb-2">Interface sounds</p>
              <Toggle
                checked={sfx}
                onChange={(v) => {
                  setSfx(v);
                  setSfxEnabled(v);
                }}
                label="Soft sounds on clicks, play and pause"
              />
            </div>
            <p className="text-[10.5px] text-faint">
              Reduced motion is respected through prefers-reduced-motion. Keyboard: space toggles playback, arrows seek, shift+arrows skip, M mutes, Q
              opens the queue, Esc closes the full player.
            </p>
          </div>
        ) : null}

        {tab === "privacy" ? (
          <div className="space-y-4">
            <div className="space-y-3 rounded-[5px] border border-white/8 p-4">
              <p className="eyebrow">Profile and activity</p>
              <Toggle
                checked={privacy.publicProfile !== false}
                onChange={(v) => setPrivacy((prev) => ({ ...prev, publicProfile: v }))}
                label="Public profile page"
              />
              <Toggle
                checked={Boolean(privacy.publicActivity)}
                onChange={(v) => setPrivacy((prev) => ({ ...prev, publicActivity: v }))}
                label="Show my listening activity to other users"
              />
              <Toggle
                checked={Boolean(privacy.hideSongTitle)}
                onChange={(v) => setPrivacy((prev) => ({ ...prev, hideSongTitle: v }))}
                label="Hide song title in Discord presence (desktop)"
              />
              <Toggle
                checked={Boolean(privacy.hideEra)}
                onChange={(v) => setPrivacy((prev) => ({ ...prev, hideEra: v }))}
                label="Hide era in Discord presence (desktop)"
              />
              <button className="btn btn-primary btn-sm" onClick={() => void saveProfile()} disabled={!me}>
                Save privacy
              </button>
              {!me ? <p className="text-[11px] text-muted">Sign in to manage privacy.</p> : null}
            </div>
          </div>
        ) : null}

        {tab === "files" ? (
          <div className="space-y-4">
            <div id="transparency" className="rounded-[5px] border border-white/8 p-4 text-[11.5px] leading-relaxed text-muted">
              <p className="eyebrow mb-2">How audio is handled</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>Streamed tracks play from external sources. CARTIFM does not host or permanently store externally streamed audio.</li>
                <li>Downloads create a local copy on your device from the same source. Nothing is stored on the server.</li>
                <li>A broken source is marked as broken, never faked as playable.</li>
                <li>Lyrics appear only when an admin published licensed or authorized lyrics.</li>
              </ul>
            </div>

            <div className="rounded-[5px] border border-white/8 p-4">
              <p className="eyebrow mb-2">Import local files</p>
              <p className="mb-3 text-[11px] text-muted">
                Import your own audio into this browser. Files stay on this device, are never uploaded, and appear below for playback.
              </p>
              <input
                type="file"
                accept="audio/*"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  const next = files.map((file) => ({ name: file.name, size: file.size, url: URL.createObjectURL(file) }));
                  setLocalFiles((prev) => [...prev, ...next]);
                  toast(`${next.length} file(s) added to this browser.`, "success");
                }}
              />
              {localFiles.length ? (
                <div className="mt-3 space-y-1">
                  {localFiles.map((file, i) => (
                    <div key={`${file.name}-${i}`} className="flex items-center gap-2 text-[11px] text-muted">
                      <span className="truncate">{file.name}</span>
                      <span className="text-faint">{Math.round(file.size / 1024)} KB</span>
                      <audio src={file.url} controls className="ml-auto h-7 max-w-[220px]" />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="rounded-[5px] border border-white/8 p-4 text-[11px] leading-relaxed text-muted">
              <p className="eyebrow mb-2">Offline and downloads</p>
              <p>
                The app installs as a PWA. Track downloads need a signed-in account and are limited by the deployment downloads flag. Artwork is cached by
                the browser; audio is not preloaded, so a track list never downloads whole files.
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
