"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers";
import { IconDownload } from "@/components/ui/icons";

interface Asset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface Release {
  tag_name: string;
  name: string;
  html_url: string;
  published_at: string;
  assets: Asset[];
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DownloadPage() {
  const { me } = useAuth();
  const [release, setRelease] = useState<Release | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("https://api.github.com/repos/praalzzzz/cartifm/releases/latest")
      .then((r) => {
        if (!r.ok) throw new Error("Could not load releases");
        return r.json();
      })
      .then((data: Release) => setRelease(data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const exe = release?.assets.find((a) => a.name.endsWith(".exe") && !a.name.endsWith(".blockmap"));
  const setup = release?.assets.find((a) => a.name.toLowerCase().includes("setup") && a.name.endsWith(".exe"));
  const portable = release?.assets.find((a) => a.name.toLowerCase().includes("1.0.0.exe") && !a.name.toLowerCase().includes("setup"));
  const ipa = release?.assets.find((a) => a.name.endsWith(".ipa"));

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow">Downloads</p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone">Get CARTIFM</h1>
      <p className="mt-3 max-w-[60ch] text-[13px] leading-relaxed text-muted">
        Download the desktop app for Windows or the iOS build. Both are built by GitHub Actions from the public repository.
      </p>

      {loading ? <p className="mt-6 text-[12px] text-muted">Loading latest release…</p> : null}
      {error ? <p className="mt-6 text-[12px] text-accent">{error}</p> : null}

      {release ? (
        <div className="mt-6 space-y-4 max-w-[720px]">
          <div className="rounded-[5px] border border-white/8 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[13px] text-bone">{release.name || release.tag_name}</p>
                <p className="mt-1 text-[11px] text-muted">
                  Released {new Date(release.published_at).toLocaleDateString()} · {release.tag_name}
                </p>
              </div>
              <a href={release.html_url} target="_blank" rel="noreferrer" className="btn btn-sm">
                View on GitHub
              </a>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[5px] border border-white/8 p-4">
              <p className="eyebrow mb-2">Windows</p>
              <p className="text-[12px] text-muted mb-3">Windows 10 or later. Unsigned, so SmartScreen will warn on first run.</p>
              <div className="flex flex-col gap-2">
                {setup ? (
                  <a href={setup.browser_download_url} className="btn btn-primary btn-sm">
                    <IconDownload size={12} /> Installer ({formatSize(setup.size)})
                  </a>
                ) : null}
                {portable ? (
                  <a href={portable.browser_download_url} className="btn btn-sm">
                    <IconDownload size={12} /> Portable ({formatSize(portable.size)})
                  </a>
                ) : null}
                {!setup && !portable && exe ? (
                  <a href={exe.browser_download_url} className="btn btn-primary btn-sm">
                    <IconDownload size={12} /> Download ({formatSize(exe.size)})
                  </a>
                ) : null}
              </div>
            </div>

            <div className="rounded-[5px] border border-white/8 p-4">
              <p className="eyebrow mb-2">iOS</p>
              <p className="text-[12px] text-muted mb-3">
                Unsigned .ipa. Install with AltStore, Sideloadly, or a signing service. Set your server URL on first launch.
              </p>
              {ipa ? (
                <a href={ipa.browser_download_url} className="btn btn-primary btn-sm">
                  <IconDownload size={12} /> Download .ipa ({formatSize(ipa.size)})
                </a>
              ) : (
                <span className="text-[11px] text-faint">No .ipa in this release.</span>
              )}
            </div>
          </div>

          <p className="text-[10.5px] text-faint">
            The iOS build is a native shell that loads your CARTIFM server. Enter the server address on first launch.
          </p>
        </div>
      ) : null}
    </div>
  );
}
