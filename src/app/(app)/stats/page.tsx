"use client";

import Link from "next/link";
import { useState } from "react";
import { useFetch } from "@/lib/client/hooks";
import { useAuth, useToast } from "@/components/providers";
import type { Track } from "@/lib/types";
import { Cover, EmptyState, SectionHeader, Skeleton, Tag } from "@/components/ui/primitives";
import { IconDownload } from "@/components/ui/icons";

interface WrappedData {
  label: string;
  hasData: boolean;
  totalMinutes: number;
  totalPlays: number;
  uniqueSongs: number;
  completedRate: number;
  topTracks: { track: Track; plays: number; minutes: number }[];
  topEras: { name: string; minutes: number; accent: string; slug: string }[];
  mostActiveDay: { date: string; minutes: number } | null;
  favoriteVersion: string | null;
  discovery: { newSongs: number; percentOfListening: number };
  monthlyTrend: { month: number; minutes: number; plays: number }[];
  firstSong: Track | null;
  mostReplayed: Track | null;
  allTimeMinutes: number;
  allTimePlays: number;
  personality: string;
}

interface StatsResponse {
  signedIn: boolean;
  overview: {
    totalMinutes: number;
    totalPlays: number;
    uniqueSongs: number;
    topEras: { name: string; minutes: number; accent: string }[];
    daily: { day: string; minutes: number }[];
  };
  wrapped: WrappedData;
  years: number[];
  achievements: { key: string; label: string; earned: boolean; detail: string }[];
}

export default function StatsPage() {
  const { me } = useAuth();
  const { toast } = useToast();
  const [period, setPeriod] = useState<"month" | "year">("month");
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [slide, setSlide] = useState(0);
  const { data, loading } = useFetch<StatsResponse>(me ? `/api/stats?period=${period}&year=${year}&month=${month}` : null, [me?.id, period, year, month]);

  if (!me) {
    return (
      <div className="px-4 py-16 md:px-8">
        <EmptyState
          title="Statistics need an account"
          body="Listening statistics and Wrapped are built from your own play history. Sign in to start recording it."
          action={
            <Link href="/login" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          }
        />
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="px-4 py-8 md:px-8">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-4 h-56 w-full" />
        <Skeleton className="mt-3 h-56 w-full" />
      </div>
    );
  }

  const w = data.wrapped;
  const slides = buildSlides(w);

  const downloadCard = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#08080a";
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = "#e8452c";
    ctx.fillRect(80, 120, 120, 6);
    ctx.fillStyle = "#ecebe6";
    ctx.font = "600 30px Inter, sans-serif";
    ctx.fillText("CARTIFM", 80, 210);
    ctx.font = "400 76px 'Instrument Serif', serif";
    ctx.fillText(period === "month" ? w.label : `${w.label} Wrapped`, 80, 330);
    ctx.font = "600 150px Inter, sans-serif";
    ctx.fillText(String(w.totalMinutes), 80, 520);
    ctx.font = "400 34px Inter, sans-serif";
    ctx.fillStyle = "#91919a";
    ctx.fillText("minutes listened", 80, 570);
    ctx.fillStyle = "#ecebe6";
    ctx.font = "500 40px Inter, sans-serif";
    ctx.fillText(`${w.uniqueSongs} recordings · ${w.personality}`, 80, 680);
    ctx.fillStyle = "#91919a";
    ctx.font = "400 30px Inter, sans-serif";
    ctx.fillText("Top songs", 80, 780);
    w.topTracks.slice(0, 5).forEach((entry, i) => {
      ctx.fillStyle = "#ecebe6";
      ctx.font = "500 34px Inter, sans-serif";
      ctx.fillText(`${i + 1}. ${entry.track.title}`, 80, 840 + i * 54);
      ctx.fillStyle = "#61616a";
      ctx.font = "400 24px Inter, sans-serif";
      ctx.fillText(entry.track.eraName, 780, 840 + i * 54);
    });
    ctx.fillStyle = "#61616a";
    ctx.font = "400 24px Inter, sans-serif";
    ctx.fillText("cartifm · private summary, no account data", 80, 1280);
    const link = document.createElement("a");
    link.download = `cartifm-wrapped-${w.label.replace(/\s+/g, "-")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast("Summary card saved.", "success");
  };

  return (
    <div className="px-4 py-7 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Listening</p>
          <h1 className="display mt-2 text-[42px] leading-none text-bone">Statistics</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="chip" data-active={period === "month"} onClick={() => setPeriod("month")}>
            Monthly
          </button>
          <button className="chip" data-active={period === "year"} onClick={() => setPeriod("year")}>
            Yearly
          </button>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="!h-8 !w-auto !py-0 !text-[11.5px]">
            {(data.years.length ? data.years : [now.getFullYear()]).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          {period === "month" ? (
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="!h-8 !w-auto !py-0 !text-[11.5px]">
              {Array.from({ length: 12 }).map((_, i) => (
                <option key={i} value={i + 1}>
                  {new Date(2024, i, 1).toLocaleString("en-US", { month: "long" })}
                </option>
              ))}
            </select>
          ) : null}
          <button className="btn btn-sm" onClick={downloadCard} disabled={!w.hasData}>
            <IconDownload size={12} /> Share card
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total minutes", value: data.overview.totalMinutes.toLocaleString() },
          { label: "Total plays", value: data.overview.totalPlays.toLocaleString() },
          { label: "Unique songs", value: data.overview.uniqueSongs.toLocaleString() },
          { label: "Completion rate", value: `${w.completedRate}%` },
        ].map((card) => (
          <div key={card.label} className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
            <p className="eyebrow">{card.label}</p>
            <p className="mt-1.5 text-[26px] font-semibold text-bone num">{card.value}</p>
          </div>
        ))}
      </div>

      {!w.hasData ? (
        <div className="mt-6">
          <EmptyState
            title={`No listening in ${w.label} yet`}
            body="Statistics are real: they only count plays recorded from this account. Play something and this page fills in."
          />
        </div>
      ) : (
        <>
          <section className="mt-7">
            <SectionHeader title={period === "month" ? "Monthly Wrapped" : "Yearly Wrapped"} subtitle="A five-card story from your own plays" />
            <div
              className="relative overflow-hidden rounded-[6px] border border-white/10 p-6 md:p-9"
              style={{ background: `radial-gradient(90% 120% at 20% 0%, ${w.topEras[0]?.accent ?? "#e8452c"}33, #0b0b0e 65%)` }}
            >
              <div className="max-w-[70ch]">
                <p className="eyebrow">
                  {slide + 1} / {slides.length}
                </p>
                <p className="display mt-3 text-[34px] leading-[1.02] text-bone md:text-[44px]">{slides[slide].title}</p>
                <p className="mt-3 text-[12.5px] leading-relaxed text-muted">{slides[slide].body}</p>
                {slides[slide].tracks?.length ? (
                  <div className="mt-4 flex flex-wrap gap-3">
                    {slides[slide].tracks!.map((track) => (
                      <div key={track.id} className="flex items-center gap-2">
                        <Cover era={track.eraName} cover={track.cover} accent={track.accent} size="xs" />
                        <span className="text-[11.5px] text-bone">{track.title}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="mt-6 flex items-center gap-2">
                  <button className="btn btn-sm" onClick={() => setSlide((s) => Math.max(0, s - 1))} disabled={slide === 0}>
                    Back
                  </button>
                  <button className="btn btn-primary btn-sm" onClick={() => setSlide((s) => Math.min(slides.length - 1, s + 1))} disabled={slide === slides.length - 1}>
                    Next
                  </button>
                  <div className="ml-3 flex gap-1">
                    {slides.map((_, i) => (
                      <button key={i} onClick={() => setSlide(i)} className={`h-1.5 w-6 rounded-full ${i === slide ? "bg-bone" : "bg-white/20"}`} aria-label={`Card ${i + 1}`} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="mt-7 grid gap-5 lg:grid-cols-2">
            <section className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
              <p className="eyebrow mb-3">Top songs</p>
              <ol className="space-y-2">
                {w.topTracks.map((entry, i) => (
                  <li key={entry.track.id} className="flex items-center gap-2.5">
                    <span className="w-4 text-[10.5px] text-faint num">{i + 1}</span>
                    <Cover era={entry.track.eraName} cover={entry.track.cover} accent={entry.track.accent} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] text-bone">{entry.track.title}</span>
                      <span className="block truncate text-[10px] text-muted">{entry.track.eraName}</span>
                    </span>
                    <span className="text-[10.5px] text-faint num">{entry.plays} plays</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
              <p className="eyebrow mb-3">Top eras</p>
              <div className="space-y-2.5">
                {w.topEras.map((era) => (
                  <div key={era.slug}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="text-bone">{era.name}</span>
                      <span className="text-faint num">{era.minutes} min</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/10">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, (era.minutes / (w.topEras[0]?.minutes || 1)) * 100)}%`, background: era.accent }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {w.favoriteVersion ? <Tag tone="accent">Favorite version: {w.favoriteVersion}</Tag> : null}
                <Tag tone="moss">{w.discovery.newSongs} new discoveries</Tag>
                {w.mostActiveDay ? <Tag>Most active: {w.mostActiveDay.date}</Tag> : null}
              </div>
            </section>
          </div>

          {period === "year" && w.monthlyTrend.length ? (
            <section className="mt-5 rounded-[5px] border border-white/8 bg-surface/40 p-4">
              <p className="eyebrow mb-3">Monthly trend</p>
              <div className="flex h-32 items-end gap-1.5">
                {w.monthlyTrend.map((entry) => {
                  const max = Math.max(...w.monthlyTrend.map((m) => m.minutes), 1);
                  return (
                    <div key={entry.month} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t-[2px] bg-accent/70"
                        style={{ height: `${Math.max(2, (entry.minutes / max) * 100)}%` }}
                        title={`${entry.minutes} min`}
                      />
                      <span className="text-[8.5px] text-faint">{new Date(2024, entry.month - 1, 1).toLocaleString("en-US", { month: "short" })}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="mt-5">
            <SectionHeader title="Achievements" subtitle="From your real activity" />
            <div className="flex flex-wrap gap-2">
              {data.achievements.map((item) => (
                <div
                  key={item.key}
                  className={`rounded-[4px] border px-3 py-2 ${item.earned ? "border-gold/40 bg-gold/5" : "border-white/8 opacity-60"}`}
                  title={item.detail}
                >
                  <p className="text-[11.5px] text-bone">{item.label}</p>
                  <p className="text-[10px] text-faint">{item.earned ? "Earned" : item.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function buildSlides(w: WrappedData) {
  return [
    {
      title: `${w.totalMinutes.toLocaleString()} minutes of Carti`,
      body: `${w.totalPlays.toLocaleString()} plays across ${w.uniqueSongs.toLocaleString()} recordings in ${w.label}. Your listening personality: ${w.personality}.`,
      tracks: [] as Track[],
    },
    {
      title: w.topTracks[0] ? `Most played: ${w.topTracks[0].track.title}` : "Most played",
      body: w.topTracks[0]
        ? `${w.topTracks[0].plays} plays from ${w.topTracks[0].track.eraName}. ${w.favoriteVersion ? `Your favorite version: ${w.favoriteVersion}.` : ""}`
        : "Not enough plays yet.",
      tracks: w.topTracks.slice(0, 4).map((entry) => entry.track),
    },
    {
      title: w.topEras[0] ? `${w.topEras[0].name} took the crown` : "Era split",
      body: w.topEras.length ? w.topEras.map((era) => `${era.name} (${era.minutes} min)`).join(", ") + "." : "No era data yet.",
      tracks: [] as Track[],
    },
    {
      title: w.mostActiveDay ? `${w.mostActiveDay.minutes} minutes on ${w.mostActiveDay.date}` : "Your listening days",
      body: `${w.completedRate}% of plays reached the end. ${w.discovery.newSongs} recordings were new to you, about ${w.discovery.percentOfListening}% of your listening.`,
      tracks: [] as Track[],
    },
    {
      title: w.firstSong ? `It started with ${w.firstSong.title}` : "All time",
      body: `All time: ${w.allTimeMinutes.toLocaleString()} minutes and ${w.allTimePlays.toLocaleString()} plays.`,
      tracks: w.firstSong ? [w.firstSong] : [],
    },
  ];
}
