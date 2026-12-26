"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth, useToast } from "@/components/providers";
import { useFetch } from "@/lib/client/hooks";
import { apiSafe } from "@/lib/client/api";
import { EmptyState, SectionHeader } from "@/components/ui/primitives";
import { IconUsers } from "@/components/ui/icons";

export default function JamPage() {
  const { me } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [name, setName] = useState("Carti session");
  const [isPublic, setIsPublic] = useState(false);
  const [allowGuestAdd, setAllowGuestAdd] = useState(true);
  const [allowGuestSkip, setAllowGuestSkip] = useState(false);
  const [allowGuestControl, setAllowGuestControl] = useState(false);
  const [maxParticipants, setMaxParticipants] = useState(12);
  const [code, setCode] = useState("");
  const { data, reload } = useFetch<{ rooms: { code: string; name: string; host_name: string }[] }>("/api/jam/rooms");

  const create = async () => {
    const res = await apiSafe<{ room: { id: string; code: string } }>("/api/jam/rooms", {
      method: "POST",
      json: { name, isPublic, allowGuestAdd, allowGuestSkip, allowGuestControl, maxParticipants, hostName: me?.username },
    });
    if (!res?.room) {
      toast("Could not create the Jam.", "error");
      return;
    }
    localStorage.setItem(`cv:jam-host-${res.room.code}`, res.room.id);
    router.push(`/jam/${res.room.code}`);
  };

  const join = async () => {
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length !== 6) {
      toast("A Jam code has 6 characters.", "error");
      return;
    }
    router.push(`/jam/${trimmed}`);
  };

  return (
    <div className="px-4 py-7 md:px-8">
      <p className="eyebrow flex items-center gap-1.5">
        <IconUsers size={11} /> Shared listening
      </p>
      <h1 className="display mt-2 text-[42px] leading-none text-bone">Jam</h1>
      <p className="mt-2 max-w-[62ch] text-[12.5px] leading-relaxed text-muted">
        Listen together. The host controls playback and the server keeps everyone on the same second. Guests can add songs, vote and request skips when the
        host allows it.
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="rounded-[6px] border border-white/10 bg-surface/40 p-5">
          <p className="eyebrow mb-3">Start a Jam</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field sm:col-span-2">
              Session name
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </label>
            <label className="field">
              Maximum participants
              <input type="number" min={2} max={40} value={maxParticipants} onChange={(e) => setMaxParticipants(Number(e.target.value))} />
            </label>
            <div />
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Public session
            </label>
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={allowGuestAdd} onChange={(e) => setAllowGuestAdd(e.target.checked)} /> Guests can add songs
            </label>
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={allowGuestSkip} onChange={(e) => setAllowGuestSkip(e.target.checked)} /> Guests can request skips
            </label>
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={allowGuestControl} onChange={(e) => setAllowGuestControl(e.target.checked)} /> Guests control playback
            </label>
          </div>
          <button className="btn btn-primary mt-4" onClick={() => void create()}>
            Create Jam
          </button>
          <p className="mt-3 text-[10.5px] leading-relaxed text-faint">
            Guests join with the 6-character code or the invite link. Playback is synchronised by the server with drift correction. No account is
            required to join.
          </p>
        </div>

        <div className="rounded-[6px] border border-white/10 bg-surface/40 p-5">
          <p className="eyebrow mb-3">Join a Jam</p>
          <div className="flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={6} className="!text-[16px] !tracking-[0.3em]" />
            <button className="btn btn-primary" onClick={() => void join()} disabled={code.length !== 6}>
              Join
            </button>
          </div>
          <p className="mt-2 text-[10.5px] text-faint">Codes use letters and numbers, for example 7KQ3MZ.</p>
        </div>
      </div>

      <div className="mt-8">
        <SectionHeader
          title="Public sessions"
          subtitle="Open Jams anyone can join"
          action={
            <button className="btn btn-sm" onClick={reload}>
              Refresh
            </button>
          }
        />
        {data?.rooms.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.rooms.map((room) => (
              <button
                key={room.code}
                onClick={() => router.push(`/jam/${room.code}`)}
                className="rounded-[5px] border border-white/8 bg-surface/40 p-4 text-left transition-colors hover:border-white/16"
              >
                <p className="text-[13px] text-bone">{room.name}</p>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  Host {room.host_name} · code {room.code}
                </p>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="No public Jams right now" body="Create one and mark it public, or join a private session with a code." />
        )}
      </div>
    </div>
  );
}
