"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { useAuth } from "@/components/providers";

export default function RegisterPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/register", { method: "POST", json: { username, email, password, displayName } });
      await refresh();
      router.push("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="eyebrow">Join the vault</p>
      <h1 className="display mt-2 text-[32px] leading-none text-bone">Create account</h1>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="field">
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} pattern="[a-z0-9_]{3,24}" required autoComplete="username" />
        </label>
        <p className="-mt-1 text-[10px] text-faint">3-24 characters: letters, numbers, underscore.</p>
        <label className="field">
          Display name (optional)
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
        </label>
        <label className="field">
          Email (optional)
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="field">
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete="new-password" />
        </label>
        {error ? <p className="rounded border border-accent/30 bg-accent/8 px-3 py-2 text-[11.5px] text-accent-soft">{error}</p> : null}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="mt-4 text-[11.5px] text-muted">
        Already have an account?{" "}
        <Link href="/login" className="link">
          Sign in
        </Link>
      </p>
      <p className="mt-2 text-[10px] leading-relaxed text-faint">
        Passwords are stored with scrypt and a per-user salt. Your email is only used for account recovery and is never shown in public pages.
      </p>
    </div>
  );
}
