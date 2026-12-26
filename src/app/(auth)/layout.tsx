import Link from "next/link";
import { BrandMark } from "@/components/shell/AppShell";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-ink">
      <header className="flex h-[64px] items-center px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark size={24} />
          <span className="text-[12.5px] font-semibold tracking-[0.02em] text-bone">CARTIFM</span>
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-[420px] rounded-[6px] border border-white/10 bg-surface/50 p-6">{children}</div>
      </main>
      <footer className="px-5 py-4 text-[10px] text-faint">
        Audio is streamed from external sources. CARTIFM does not host externally streamed audio.
      </footer>
    </div>
  );
}
