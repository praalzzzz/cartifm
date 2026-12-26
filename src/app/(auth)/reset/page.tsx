"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiSafe } from "@/lib/client/api";

export default function ResetPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("token");
    if (fromUrl) setToken(fromUrl);
  }, []);

  const request = async () => {
    setError(null);
    const res = await apiSafe<{ url?: string; message?: string }>("/api/auth/reset", { method: "POST", json: { action: "request", identifier } });
    if (res?.url) {
      setToken(res.url.split("token=")[1] ?? "");
      setMessage("Reset link created. It is valid for one hour.");
    } else {
      setMessage("If that account exists, a reset link was created. This server has no mail service, so ask the owner for the link.");
    }
  };

  const confirm = async () => {
    setError(null);
    const res = await apiSafe("/api/auth/reset", { method: "POST", json: { action: "confirm", token, password } });
    if (res) {
      setMessage("Password changed. All other sessions were signed out.");
      setTimeout(() => router.push("/login"), 1200);
    } else {
      setError("This reset link is invalid or expired.");
    }
  };

  return (
    <div>
      <p className="eyebrow">Account recovery</p>
      <h1 className="display mt-2 text-[32px] leading-none text-bone">Reset password</h1>

      <div className="mt-5 space-y-3">
        <label className="field">
          Username or email
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
        </label>
        <button className="btn btn-sm w-full" onClick={() => void request()} disabled={identifier.length < 3}>
          Create reset link
        </button>
        <div className="h-px bg-white/8" />
        <label className="field">
          Reset token
          <input value={token} onChange={(e) => setToken(e.target.value)} />
        </label>
        <label className="field">
          New password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} />
        </label>
        <button className="btn btn-primary btn-sm w-full" onClick={() => void confirm()} disabled={!token || password.length < 8}>
          Set new password
        </button>
        {message ? <p className="rounded border border-moss/30 bg-moss/8 px-3 py-2 text-[11.5px] text-moss">{message}</p> : null}
        {error ? <p className="rounded border border-accent/30 bg-accent/8 px-3 py-2 text-[11.5px] text-accent-soft">{error}</p> : null}
      </div>
      <p className="mt-4 text-[11px] text-faint">
        <Link href="/login" className="link">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
