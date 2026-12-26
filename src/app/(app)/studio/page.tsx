"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth, useToast } from "@/components/providers";
import { useFetch } from "@/lib/client/hooks";
import { api, apiSafe } from "@/lib/client/api";
import { EmptyState, Skeleton } from "@/components/ui/primitives";
import { IconPlus, IconWave } from "@/components/ui/icons";

interface Mix {
  id: number;
  name: string;
  description: string;
  items: { songId: number }[];
  updatedAt: string;
}

export default function StudioPage() {
  const { me } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const { data, loading, reload } = useFetch<{ mixes: Mix[] }>(me ? "/api/mixes" : null, [me?.id]);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  if (!me) {
    return (
      <div className="px-4 py-16 md:px-8">
        <EmptyState
          title="Mix Studio needs an account"
          body="Save transitions and mixes to your library. Sign in to build a mix."
          action={
            <Link href="/login" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          }
        />
      </div>
    );
  }

  const create = async () => {
    setCreating(true);
    const res = await apiSafe<{ id: number }>("/api/mixes", {
      method: "POST",
      json: { name: name.trim() || "Untitled mix", items: [] },
    });
    setCreating(false);
    if (res?.id) router.push(`/studio/${res.id}`);
    else toast("Could not create the mix.", "error");
  };

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow flex items-center gap-1.5">
        <IconWave size={11} /> Transitions
      </p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone">Mix Studio</h1>
      <p className="mt-2 max-w-[62ch] text-[12.5px] leading-relaxed text-muted">
        Build a transition between two tracks: waveforms, fade curves, timing, bass swap and speed. Save the mix to your library and preview each blend.
      </p>

      <div className="mt-6 flex max-w-[560px] gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name a new mix" maxLength={80} />
        <button className="btn btn-primary" onClick={() => void create()} disabled={creating}>
          <IconPlus size={13} /> New mix
        </button>
      </div>

      <div className="mt-7">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : data?.mixes.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.mixes.map((mix) => (
              <div key={mix.id} className="rounded-[5px] border border-white/8 bg-surface/40 p-4">
                <Link href={`/studio/${mix.id}`} className="text-[13px] text-bone hover:underline">
                  {mix.name}
                </Link>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {mix.items.length} track{mix.items.length === 1 ? "" : "s"} · updated {new Date(mix.updatedAt).toLocaleDateString()}
                </p>
                <div className="mt-3 flex gap-2">
                  <Link href={`/studio/${mix.id}`} className="btn btn-sm">
                    Open
                  </Link>
                  <button
                    className="btn btn-sm text-accent"
                    onClick={async () => {
                      if (!confirm("Delete this mix?")) return;
                      await apiSafe(`/api/mixes/${mix.id}`, { method: "DELETE" });
                      reload();
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No mixes yet" body="Name a mix above and add two tracks to start a transition." />
        )}
      </div>

      <div className="mt-8 rounded-[5px] border border-white/8 p-4 text-[11px] leading-relaxed text-muted">
        <p className="text-bone">Transition presets used by Automix</p>
        <p className="mt-1">
          Smooth: 6 second equal-power blend. Classic crossfade: 4 seconds linear. Quick cut: 0.4 seconds. Long blend: 10 seconds. Bass swap: cuts the low
          end of the outgoing deck at the midpoint. Energy build: incoming track rises from 20% and the outgoing fades after. Automatic picks from track
          length and quality. Without beat analysis the engine always falls back to a plain crossfade.
        </p>
        <button
          className="btn btn-sm mt-3"
          onClick={async () => {
            await api("/api/mixes", {
              method: "POST",
              json: { name: "Preset demo mix", description: "Created from the studio overview", items: [] },
            });
            reload();
            toast("Empty mix created. Open it to add tracks.", "success");
          }}
        >
          Create a draft mix
        </button>
      </div>
    </div>
  );
}
