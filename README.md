# CARTIFM

A music platform for Playboi Carti's discography, built from the two community trackers. It has eras, versions, a real player, accounts, Jam rooms, Mix Studio, an AI DJ and admin tools.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript + Tailwind v4
- SQLite through Node's built-in `node:sqlite` (`data/cartifm.db`)
- Custom Node server `server.mjs`: serves Next and upgrades `/api/jam/ws` to WebSocket (`ws`)
- Self-hosted Inter + Instrument Serif fonts, no UI or state libraries

## Setup

```bash
npm install
cp .env.example .env.local   # then edit the values
npx tsx scripts/import-trackers.ts
npm run dev                  # http://127.0.0.1:3000
```

`.env.local` needs at least:

| Key | Purpose |
| --- | --- |
| `DATABASE_PATH` | SQLite file, default `./data/cartifm.db` |
| `APP_SECRET` | Session token pepper and internal sync token |
| `OWNER_USERNAME` / `OWNER_EMAIL` / `OWNER_PASSWORD` | Account made by the seed |
| `TRACKER_1_ID`, `TRACKER_1_GID`, `TRACKER_2_ID`, `TRACKER_2_GID` | Google Sheet trackers read as gviz CSV |
| `TRACKER_SYNC_MINUTES` | Background sync interval, `0` turns it off |
| `LASTFM_API_KEY`, `LASTFM_API_SECRET` | Optional scrobbling |

Create the owner account, feature flags and the first announcement:

```bash
npm run seed
```

Sign in with the `OWNER_*` credentials. To reset the owner password, run `OWNER_RESET_PASSWORD=1 npm run seed`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on 127.0.0.1:3000, including the Jam WebSocket |
| `npm run build` | Production build |
| `npm start` | Production server |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Parser, dedupe-filter and audio-link tests (`tsx --test`) |
| `npm run import` | Sync both trackers (also available from Admin → Trackers) |
| `npm run seed` | Owner, feature flags, welcome announcement |

Helper scripts: `scripts/inspect.ts` prints catalogue counts, `scripts/q.ts "SQL"` runs a query.

## How the catalogue is built

Both trackers are fetched as CSV and parsed with the same rules:

- Era names are normalized (`WLR [V1]` → `Whole Lotta Red [V1]`), banner and header rows are dropped.
- Each row is split into artist, title, features, producers and version tags; versions stay separate and are grouped for the version selector.
- Audio links: pillows share links (`https://pillows.su/f/<hash>`) become streamable `https://api.pillows.su/api/download/<hash>` URLs. Direct audio files are used as-is. Everything else is kept as a link only.
- Songs found in both trackers get one stable preferred source per song (a hash of the song key) with fallback to the other tracker. An admin choice (`source_locked`) survives later syncs, as do manual metadata edits.
- Rows that disappear from the trackers are archived, not deleted.

`ready` means a playable stream, `external_only` means links exist but no stream, `unavailable` means nothing playable. The UI shows these states instead of faking playback.

## Audio and rights

Audio is streamed from the external source in the browser. CARTIFM does not host or re-upload it; nothing is written to `data/`. Downloads are a proxied transfer of the same external file and only appear when the `downloads` feature flag is on. Metadata and links come from the community trackers, including leaks and unreleased material.

## Features

- Catalogue: home, eras, era pages with sort/status filters, search with tags and era filters, playlists (manual and smart), liked songs, history, shares.
- Player: queue, shuffle/repeat, crossfade, gapless handoff, 10-band EQ, bass boost with a limiter, speed/pitch, reverb, presets, media keys, position restore between pages.
- AI DJ: rule-based sessions from your plays, likes and skips, with explainable picks and feedback. No paid API.
- Jam: host-controlled shared listening. State lives in SQLite, clients sync over the WebSocket with drift correction and a polling fallback.
- Mix Studio: build timed mixes from the catalogue.
- Accounts: scrypt passwords, opaque session cookies, roles (owner, admin, moderator, editor, member) and permissions, password reset tokens, audit log.
- Community: follows, ratings, reactions, reports, lyrics with timings and moderation.
- Admin: overview, catalogue editing, tracker sync, era artwork, announcements, users, lyrics, reports, feature flags, audit log.
- Last.fm scrobbling through the integration settings.

Discord Rich Presence needs a desktop shell (Electron or Tauri) because the browser cannot talk to Discord IPC. The same applies to native media controls outside the browser's Media Session API.

## Data and privacy

Plays store a user id or an anonymous session key, the song, duration and source. Settings such as EQ presets and recent searches stay in the browser. Admin actions are written to `audit_logs` with the actor and a diff.

## Layout

```
server.mjs                  Next + Jam WebSocket, optional tracker scheduler
scripts/                    import, seed, inspect, query helpers
src/app/(app)/              main pages (home, eras, search, library, DJ, jam, studio, stats, settings, admin, ...)
src/app/(auth)/             login, register, reset
src/app/api/                REST routes behind the UI
src/components/             player, providers, track lists, cards, primitives
src/lib/tracker.ts          CSV parsing, eras, tags, audio URL resolution
src/lib/server/             db, importer, queries, recommendations, jam, lastfm, stats
tests/                      parser and audio-link tests
```
