"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { useAuth } from "@/components/providers";

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", json: { identifier, password } });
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
      <p className="eyebrow">Welcome back</p>
      <h1 className="display mt-2 text-[32px] leading-none text-bone">Sign in</h1>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="field">
          Username or email
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error ? <p className="rounded border border-accent/30 bg-accent/8 px-3 py-2 text-[11.5px] text-accent-soft">{error}</p> : null}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="mt-4 text-[11.5px] text-muted">
        No account?{" "}
        <Link href="/register" className="link">
          Create one
        </Link>
        . You can also listen as a guest without signing in.
      </p>
      <p className="mt-2 text-[11px] text-faint">
        Forgot your password?{" "}
        <Link href="/reset" className="link">
          Reset it
        </Link>
        .
      </p>
    </div>
  );
}
