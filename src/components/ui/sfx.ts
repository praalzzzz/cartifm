"use client";

/**
 * Small interface sounds. They are synthesized with the Web Audio API, so
 * there are no audio files to load. Players can turn them off in Settings.
 */

const STORAGE_KEY = "cv:sfx";

let ctx: AudioContext | null = null;
let cached: boolean | null = null;

export function sfxEnabled(): boolean {
  if (cached != null) return cached;
  if (typeof window === "undefined") return false;
  cached = window.localStorage.getItem(STORAGE_KEY) !== "off";
  return cached;
}

export function setSfxEnabled(value: boolean) {
  cached = value;
  if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, value ? "on" : "off");
  if (value) playSfx("toggle");
}

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

function tone(audio: AudioContext, freq: number, start: number, duration: number, gain: number, type: OscillatorType = "sine") {
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp);
  amp.connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export type SfxName = "tap" | "play" | "pause" | "toggle" | "nav" | "success";

export function playSfx(name: SfxName) {
  if (!sfxEnabled()) return;
  const audio = context();
  if (!audio) return;
  const t = audio.currentTime;
  switch (name) {
    case "tap":
      tone(audio, 640, t, 0.05, 0.026, "triangle");
      break;
    case "nav":
      tone(audio, 460, t, 0.07, 0.02, "sine");
      break;
    case "toggle":
      tone(audio, 880, t, 0.045, 0.02, "sine");
      break;
    case "play":
      tone(audio, 520, t, 0.07, 0.028, "triangle");
      tone(audio, 780, t + 0.05, 0.09, 0.026, "triangle");
      break;
    case "pause":
      tone(audio, 620, t, 0.06, 0.024, "triangle");
      tone(audio, 420, t + 0.045, 0.08, 0.02, "triangle");
      break;
    case "success":
      tone(audio, 660, t, 0.08, 0.024, "sine");
      tone(audio, 880, t + 0.07, 0.12, 0.022, "sine");
      break;
  }
}

/** One global listener: a soft sound for buttons, links, chips and tiles. */
export function installSfx(): () => void {
  const onClick = (event: MouseEvent) => {
    if (!sfxEnabled()) return;
    const target = event.target as Element | null;
    const hit = target?.closest?.("button, a, [role='button'], [role='switch'], .chip, .tile, summary, label.btn");
    if (!hit) return;
    if ((hit as HTMLButtonElement).disabled) return;
    const aria = (hit.getAttribute("aria-label") ?? "").toLowerCase();
    if (aria.startsWith("play")) {
      playSfx("play");
      return;
    }
    if (aria.startsWith("pause")) {
      playSfx("pause");
      return;
    }
    if (hit.getAttribute("role") === "switch") {
      playSfx("toggle");
      return;
    }
    if (hit.tagName === "A") {
      playSfx("nav");
      return;
    }
    playSfx("tap");
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
