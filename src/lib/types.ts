import type { Role } from "./rbac";

export interface TrackTag {
  label: string;
  tone?: "accent" | "gold" | "moss" | "default";
}

export interface Track {
  id: number;
  title: string;
  artist: string | null;
  eraId: number;
  eraName: string;
  eraSlug: string;
  accent: string;
  cover: string | null;
  versionKey: string;
  versionLabel: string | null;
  aliases: string[];
  producers: string[];
  features: string[];
  tags: string[];
  quality: string | null;
  availability: string | null;
  recordingType: string | null;
  releaseStatus: string;
  durationSec: number | null;
  leakDate: string | null;
  fileDate: string | null;
  notes: string;
  playCount: number;
  audioStatus: "ready" | "external_only" | "unavailable" | "unknown" | "broken";
  selectedSource: string | null;
  hasVersions: boolean;
  versionCount: number;
  createdAt: string;
}

export interface EraSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  periodStart: string | null;
  periodEnd: string | null;
  accent: string;
  cover: string | null;
  trackCount: number;
  playableCount: number;
  totalDurationSec: number;
}

export interface PlayableTrack {
  id: number;
  title: string;
  artist: string | null;
  eraName: string;
  eraSlug: string;
  accent: string;
  cover: string | null;
  versionLabel: string | null;
  quality: string | null;
  availability: string | null;
  durationSec: number | null;
  tags: string[];
  sources: { tracker: string; url: string; quality: string | null; availability: string | null }[];
  selectedSource: string | null;
  audioStatus: string;
  externalLinks: { tracker: string; url: string }[];
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string;
  coverPath: string | null;
  isPublic: boolean;
  isCollab: boolean;
  smartRules: SmartRules | null;
  trackCount: number;
  ownerId: number;
  ownerName?: string;
  updatedAt: string;
}

export interface SmartRules {
  eraId?: number;
  tags?: string[];
  quality?: string;
  audioStatus?: string;
  minDuration?: number;
  maxDuration?: number;
  unheard?: boolean;
  mostPlayedDays?: number;
  addedWithinDays?: number;
  likedOnly?: boolean;
  limit?: number;
  sort?: "recent" | "plays" | "duration" | "title";
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  coverPath: string | null;
  category: string;
  priority: string;
  pinned: boolean;
  status: string;
  publishAt: string;
  expiresAt: string | null;
  createdAt: string;
  authorName: string | null;
  authorRole: Role | null;
  read?: boolean;
}

export type ViewMode = "grid" | "list";

export interface HomeData {
  continueListening: { track: Track; positionMs: number } | null;
  recentlyPlayed: Track[];
  favoriteEras: EraSummary[];
  dailyMixes: { key: string; title: string; subtitle: string; tracks: Track[]; accent: string }[];
  madeForYou: { key: string; title: string; subtitle: string; tracks: Track[]; accent: string }[];
  discover: Track[];
  trending: Track[];
  recentlyAdded: Track[];
  newFromTrackers: Track[];
  djPicks: Track[];
  announcements: Announcement[];
  mostPlayed: Track[];
  stats: { minutesThisWeek: number; playsThisWeek: number; streakDays: number };
}
