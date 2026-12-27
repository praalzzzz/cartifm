"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/primitives";
import { useAuth } from "@/components/providers";
import { IconDownload, IconLyrics, IconCheck, IconWave } from "@/components/ui/icons";

export type LyricsFormatChoice = "none" | "lrc" | "ttml";

/**
 * Download dialog shared by single tracks and eras. When the song or era has
 * published lyrics, it asks whether to include them and in which format:
 * .lrc (line/word synced) or .ttml (Apple Music / Spicy Lyrics).
 */
export function DownloadDialog({
  open,
  onClose,
  title,
  subtitle,
  baseUrl,
  lyricsAvailable,
  kind = "track",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  baseUrl: string;
  lyricsAvailable: boolean;
  kind?: "track" | "era";
}) {
  const { me } = useAuth();
  const [includeLyrics, setIncludeLyrics] = useState(false);
  const [format, setFormat] = useState<"lrc" | "ttml">("lrc");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!open) {
      setIncludeLyrics(false);
      setFormat("lrc");
      setStarted(false);
    }
  }, [open]);

  const formatChoice: LyricsFormatChoice = includeLyrics ? format : "none";
  const href = `${baseUrl}?lyrics=${formatChoice}`;

  const startDownload = () => {
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "";
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setStarted(true);
  };

  return (
    <Modal open={open} onClose={onClose} title={`Download ${kind === "era" ? "era" : "song"}`} width="460px">
      <div className="pop space-y-4">
        <div className="flex items-center gap-3 rounded-[6px] border border-white/8 bg-surface-2/50 p-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 text-accent">
            <IconDownload size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-bone">{title}</p>
            {subtitle ? <p className="truncate text-[11px] text-muted">{subtitle}</p> : null}
          </div>
        </div>

        {!me ? (
          <div className="rounded-[5px] border border-accent/30 bg-accent/8 p-3 text-[11.5px] text-accent-soft">
            <Link href="/login" className="underline underline-offset-4" onClick={onClose}>
              Sign in
            </Link>{" "}
            to download audio. Downloads keep real ID3 metadata (title, artist, era, cover art) in every file.
          </div>
        ) : (
          <>
            {lyricsAvailable ? (
              <div className="rounded-[6px] border border-white/10 p-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 text-accent">
                    <IconLyrics size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium text-bone">This {kind === "era" ? "era has songs with lyrics" : "song has lyrics"}. Include them?</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">Lyrics are saved next to the audio file{kind === "era" ? "s" : ""} in the archive.</p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={includeLyrics}
                    aria-label="Include lyrics"
                    onClick={() => setIncludeLyrics((v) => !v)}
                    className={`relative mt-0.5 h-[18px] w-[32px] shrink-0 rounded-full transition-colors ${includeLyrics ? "bg-accent" : "bg-white/15"}`}
                  >
                    <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 ${includeLyrics ? "translate-x-[16px]" : "translate-x-[2px]"}`} />
                  </button>
                </div>

                {includeLyrics ? (
                  <div className="fade mt-3 grid gap-2 border-t border-white/8 pt-3">
                    {(
                      [
                        { key: "lrc", title: ".lrc", desc: "Line-synced lyrics. Plain LRC or enhanced word timing when available." },
                        { key: "ttml", title: ".ttml", desc: "Apple Music / Spicy Lyrics format (word timing when available)." },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.key}
                        onClick={() => setFormat(option.key)}
                        className={`flex items-start gap-2.5 rounded-[5px] border p-2.5 text-left transition-colors ${
                          format === option.key ? "border-accent/50 bg-accent/8" : "border-white/8 hover:border-white/20"
                        }`}
                      >
                        <span className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded-full border ${format === option.key ? "border-accent bg-accent text-white" : "border-white/25"}`}>
                          {format === option.key ? <IconCheck size={10} /> : null}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12.5px] font-medium text-bone">{option.title}</span>
                          <span className="block text-[10.5px] leading-relaxed text-muted">{option.desc}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-[11.5px] leading-relaxed text-muted">
                No published lyrics for this {kind === "era" ? "era" : "song"} yet. You can find lyrics in the player or submit synced lyrics for admin approval.
              </p>
            )}

            <div className="rounded-[5px] border border-white/8 bg-surface-2/40 p-2.5 text-[10.5px] leading-relaxed text-muted">
              Files include ID3 metadata: title, artist, album (era), track number and cover art.
              {kind === "era" ? " The ZIP also has a metadata.json with every recording's details." : ""}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button className="btn btn-sm" onClick={onClose}>
                {started ? "Close" : "Cancel"}
              </button>
              <button className="btn btn-primary btn-sm" onClick={startDownload}>
                {started ? <IconWave size={12} /> : <IconDownload size={12} />} {started ? "Download again" : "Start download"}
              </button>
            </div>
            {started ? (
              <p className="fade text-right text-[10.5px] text-moss">
                Download started. {kind === "era" ? "Large eras take a moment while files are prepared." : ""}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
