import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink px-6 text-center">
      <p className="eyebrow">404</p>
      <h1 className="display text-[42px] leading-none text-bone">This page is not in the vault.</h1>
      <p className="max-w-[46ch] text-[12.5px] text-muted">The link may be old, or the recording or era was removed from the trackers.</p>
      <div className="flex gap-2">
        <Link href="/" className="btn btn-primary btn-sm">
          Home
        </Link>
        <Link href="/eras" className="btn btn-sm">
          Browse eras
        </Link>
      </div>
    </div>
  );
}
