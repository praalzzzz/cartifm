"use client";

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink px-6 text-center">
      <p className="eyebrow">Something broke</p>
      <h1 className="display text-[36px] leading-none text-bone">This screen hit an error.</h1>
      <p className="max-w-[52ch] text-[12px] text-muted">{error.message || "Unknown error."}</p>
      <div className="flex gap-2">
        <button className="btn btn-primary btn-sm" onClick={reset}>
          Try again
        </button>
        <a href="/" className="btn btn-sm">
          Home
        </a>
      </div>
    </div>
  );
}
