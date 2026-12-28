/**
 * Web Audio playback engine.
 *
 * Signal chain per deck:
 *   <audio> -> MediaElementSource -> preamp -> 10-band EQ -> bass shelf
 *           -> limiter -> deck gain -> (reverb send) -> master -> analyser -> out
 *
 * Two decks allow crossfades and gapless handoff. Everything here is real
 * processing: settings change the audible output, nothing is simulated.
 */

export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export type EQPresetName =
  | "Flat"
  | "Bass Boost"
  | "Deep Bass"
  | "Hip-Hop"
  | "Trap"
  | "Vocal"
  | "Treble Boost"
  | "Warm"
  | "Custom";

export const EQ_PRESETS: Record<Exclude<EQPresetName, "Custom">, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass Boost": [7, 6, 5, 2, 0, 0, 0, 0, 0, 0],
  "Deep Bass": [9, 8, 6, 3, 1, 0, 0, 0, 0, 0],
  "Hip-Hop": [6, 5, 3, 0, -1, 0, 1.5, 2, 2.5, 2],
  Trap: [8, 6, 2, 0, -2, 1, 2, 3, 3, 2],
  Vocal: [-2, -1, 0, 1, 3, 4, 4, 2, 0, -1],
  "Treble Boost": [-1, -1, 0, 0, 0, 1, 3, 5, 6, 6],
  Warm: [2, 2, 1, 0.5, 0, -0.5, -1, -1.5, -2, -2],
};

export interface AudioSettings {
  volume: number;
  muted: boolean;
  eqEnabled: boolean;
  eqPreset: EQPresetName;
  eqGains: number[];
  preamp: number;
  bassBoost: number;
  speed: number;
  pitchPreserve: boolean;
  pitchSemitones: number;
  reverb: number;
  crossfadeSec: number;
  gapless: boolean;
  normalize: boolean;
  mono: boolean;
  balance: number;
  normalizeTarget: number;
}

export const DEFAULT_SETTINGS: AudioSettings = {
  volume: 0.85,
  muted: false,
  eqEnabled: false,
  eqPreset: "Flat",
  eqGains: [...EQ_PRESETS.Flat],
  preamp: 0,
  bassBoost: 0,
  speed: 1,
  pitchPreserve: true,
  pitchSemitones: 0,
  reverb: 0,
  crossfadeSec: 0,
  gapless: true,
  normalize: false,
  mono: false,
  balance: 0,
  normalizeTarget: -14,
};

export const SPEED_PRESETS = [
  { label: "Slowed", speed: 0.85, reverb: 0.28, pitchPreserve: true },
  { label: "Slowed + Reverb", speed: 0.8, reverb: 0.55, pitchPreserve: true },
  { label: "Nightcore", speed: 1.25, reverb: 0.05, pitchPreserve: true },
  { label: "Half Speed", speed: 0.5, reverb: 0.1, pitchPreserve: true },
] as const;

export type DeckName = "a" | "b";

interface Deck {
  name: DeckName;
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  preamp: GainNode | null;
  filters: BiquadFilterNode[];
  bass: BiquadFilterNode | null;
  limiter: DynamicsCompressorNode | null;
  deckGain: GainNode | null;
  reverbSend: GainNode | null;
  normalizeGain: GainNode | null;
  urls: string[];
  urlIndex: number;
  trackKey: string | null;
  duration: number;
}

export interface EngineEvents {
  onState: (state: {
    playing: boolean;
    position: number;
    duration: number;
    buffered: number;
    deck: DeckName;
    loading: boolean;
    error: string | null;
  }) => void;
  onEnded: () => void;
  onError: (message: string, trackKey: string | null) => void;
  onSourceChange: (trackKey: string, url: string, index: number) => void;
}

function makeImpulse(ctx: AudioContext, seconds = 2.4, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private panner: StereoPannerNode | null = null;
  private monoSum: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private wetGain: GainNode | null = null;
  private decks: Record<DeckName, Deck>;
  active: DeckName = "a";
  private settings: AudioSettings = { ...DEFAULT_SETTINGS };
  private events: EngineEvents;
  private raf = 0;
  private lastTimeUpdate = 0;
  private rmsTimer = 0;
  private waitingForAudio = false;
  private loadTimer = 0;
  private blocked = false;

  constructor(events: EngineEvents) {
    this.events = events;
    this.decks = {
      a: this.createDeck("a"),
      b: this.createDeck("b"),
    };
  }

  private createDeck(name: DeckName): Deck {
    const audio = new Audio();
    audio.preload = "auto";
    audio.crossOrigin = "anonymous";
    audio.setAttribute("playsinline", "true");
    const deck: Deck = {
      name,
      audio,
      source: null,
      preamp: null,
      filters: [],
      bass: null,
      limiter: null,
      deckGain: null,
      reverbSend: null,
      normalizeGain: null,
      urls: [],
      urlIndex: 0,
      trackKey: null,
      duration: 0,
    };
    audio.addEventListener("ended", () => {
      if (this.active === deck.name) this.events.onEnded();
    });
    audio.addEventListener("error", () => this.handleDeckError(deck));
    audio.addEventListener("timeupdate", () => this.emitState());
    audio.addEventListener("loadedmetadata", () => {
      deck.duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.emitState();
    });
    const clearWaiting = () => {
      this.waitingForAudio = false;
      window.clearTimeout(this.loadTimer);
    };
    audio.addEventListener("waiting", () => this.emitState(true));
    audio.addEventListener("playing", () => {
      clearWaiting();
      this.emitState();
    });
    audio.addEventListener("canplay", () => {
      if (this.waitingForAudio) {
        clearWaiting();
        this.emitState();
      }
    });
    audio.addEventListener("pause", () => {
      clearWaiting();
      this.emitState();
    });
    audio.addEventListener("stalled", () => this.emitState(true));
    return deck;
  }

  /** Resume audio after the tab or app comes back from the background. */
  async resumeContext() {
    if (!this.ctx) return;
    try {
      if (this.ctx.state !== "running") await this.ctx.resume();
    } catch {
      /* ignore */
    }
  }

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.settings.muted ? 0 : this.settings.volume;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;

    const panner = ctx.createStereoPanner();
    panner.pan.value = this.settings.balance;

    const sum = ctx.createGain();

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;

    const convolver = ctx.createConvolver();
    convolver.buffer = makeImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0;

    sum.connect(limiter);
    limiter.connect(panner);
    panner.connect(master);
    master.connect(analyser);
    analyser.connect(ctx.destination);
    convolver.connect(wet);
    wet.connect(master);

    this.master = master;
    this.analyser = analyser;
    this.panner = panner;
    this.monoSum = sum;
    this.convolver = convolver;
    this.wetGain = wet;

    for (const deck of Object.values(this.decks)) this.buildChain(deck);
    this.startMeter();
    return ctx;
  }

  private buildChain(deck: Deck) {
    const ctx = this.ctx!;
    if (deck.source) return;
    const source = ctx.createMediaElementSource(deck.audio);
    const preamp = ctx.createGain();
    preamp.gain.value = this.dbToGain(this.settings.preamp);

    const filters = EQ_BANDS.map((freq) => {
      const filter = ctx.createBiquadFilter();
      filter.type = "peaking";
      filter.frequency.value = freq;
      filter.Q.value = 1.1;
      filter.gain.value = this.settings.eqEnabled ? this.settings.eqGains[EQ_BANDS.indexOf(freq)] ?? 0 : 0;
      return filter;
    });

    const bass = ctx.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 110;
    bass.gain.value = this.settings.bassBoost;

    const normalizeGain = ctx.createGain();
    normalizeGain.gain.value = 1;

    const deckGain = ctx.createGain();
    deckGain.gain.value = deck.name === this.active ? 1 : 0;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = this.settings.reverb;

    source.connect(preamp);
    let node: AudioNode = preamp;
    for (const filter of filters) {
      node.connect(filter);
      node = filter;
    }
    node.connect(bass);
    bass.connect(normalizeGain);
    normalizeGain.connect(deckGain);
    deckGain.connect(this.monoSum!);
    deckGain.connect(reverbSend);
    reverbSend.connect(this.convolver!);

    deck.source = source;
    deck.preamp = preamp;
    deck.filters = filters;
    deck.bass = bass;
    deck.normalizeGain = normalizeGain;
    deck.deckGain = deckGain;
    deck.reverbSend = reverbSend;
    deck.audio.preservesPitch = this.settings.pitchPreserve;
  }

  private dbToGain(db: number) {
    return Math.pow(10, db / 20);
  }

  private startMeter() {
    const analyser = this.analyser!;
    const buffer = new Float32Array(analyser.fftSize);
    const tick = () => {
      if (this.settings.normalize) {
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
        const rms = Math.sqrt(sum / buffer.length);
        if (rms > 0.0005) {
          const db = 20 * Math.log10(rms);
          const correction = Math.max(-12, Math.min(12, this.settings.normalizeTarget + 9 - db));
          const target = this.dbToGain(correction * 0.35);
          for (const deck of Object.values(this.decks)) {
            if (deck.normalizeGain) {
              const now = this.ctx!.currentTime;
              deck.normalizeGain.gain.setTargetAtTime(target, now, 1.2);
            }
          }
        }
      }
      this.rmsTimer = window.setTimeout(tick, 400);
    };
    const now = performance.now();
    if (now - this.lastTimeUpdate > 100) {
      this.lastTimeUpdate = now;
      tick();
    } else {
      tick();
    }
  }

  private handleDeckError(deck: Deck) {
    if (deck.name !== this.active) return;
    if (deck.urlIndex + 1 < deck.urls.length) {
      deck.urlIndex += 1;
      deck.audio.src = deck.urls[deck.urlIndex];
      deck.audio.load();
      this.events.onSourceChange(deck.trackKey ?? "", deck.urls[deck.urlIndex], deck.urlIndex);
      void deck.audio.play().catch(() => undefined);
      return;
    }
    this.events.onError("This recording could not be loaded from its source.", deck.trackKey);
  }

  private emitState(loading?: boolean) {
    const deck = this.decks[this.active];
    const buffered = deck.audio.buffered.length ? deck.audio.buffered.end(deck.audio.buffered.length - 1) : 0;
    this.events.onState({
      playing: !deck.audio.paused,
      position: deck.audio.currentTime || 0,
      duration: Number.isFinite(deck.audio.duration) ? deck.audio.duration : deck.duration,
      buffered,
      deck: this.active,
      loading: loading ?? this.waitingForAudio,
      error: null,
    });
  }

  async load(urls: string[], trackKey: string, autoplay: boolean, startAt = 0) {
    const ctx = this.ensureContext();
    // Resume in parallel. Do not await it before play(): on iOS and Safari an
    // awaited call can use up the tap that allowed audio in the first place.
    const resume = ctx.state === "suspended" ? ctx.resume().catch(() => undefined) : Promise.resolve();
    const deck = this.decks[this.active];
    this.blocked = false;
    deck.urls = urls;
    deck.urlIndex = 0;
    deck.trackKey = trackKey;
    if (!urls.length) {
      this.events.onError("No playable source is available for this recording.", trackKey);
      return;
    }
    this.waitingForAudio = true;
    window.clearTimeout(this.loadTimer);
    // Never leave the UI on a spinner forever if the source silently stalls.
    this.loadTimer = window.setTimeout(() => {
      if (this.waitingForAudio) {
        this.waitingForAudio = false;
        this.emitState();
      }
    }, 15_000);
    deck.audio.src = urls[0];
    deck.audio.playbackRate = this.settings.speed;
    deck.audio.preservesPitch = this.settings.pitchPreserve;
    deck.audio.load();
    if (deck.deckGain) {
      deck.deckGain.gain.cancelScheduledValues(ctx.currentTime);
      deck.deckGain.gain.setValueAtTime(1, ctx.currentTime);
    }
    if (startAt > 0) {
      deck.audio.addEventListener(
        "loadedmetadata",
        () => {
          deck.audio.currentTime = Math.min(startAt, Math.max(0, (deck.audio.duration || startAt) - 0.5));
        },
        { once: true },
      );
    }
    if (autoplay) {
      try {
        await deck.audio.play();
        this.blocked = false;
      } catch {
        this.waitingForAudio = false;
        window.clearTimeout(this.loadTimer);
        this.blocked = true;
        this.events.onError("Tap play to start this song.", trackKey);
      }
    } else {
      this.waitingForAudio = false;
      window.clearTimeout(this.loadTimer);
    }
    await resume;
    this.emitState();
  }

  async play() {
    const ctx = this.ensureContext();
    const resume = ctx.state === "suspended" ? ctx.resume().catch(() => undefined) : Promise.resolve();
    try {
      await this.decks[this.active].audio.play();
      this.blocked = false;
    } catch {
      this.blocked = true;
      this.events.onError("Tap play to start this song.", this.decks[this.active].trackKey);
    }
    await resume;
    this.emitState();
  }

  /**
   * Try a blocked play again. Called on the next tap or key press, which is the
   * gesture the browser wants. Returns true when the song starts.
   */
  async retryIfBlocked(): Promise<boolean> {
    if (!this.blocked) return false;
    const deck = this.decks[this.active];
    if (!deck.trackKey) return false;
    if (this.ctx && this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        /* ignore */
      }
    }
    try {
      await deck.audio.play();
      this.blocked = false;
      this.emitState();
      return true;
    } catch {
      return false;
    }
  }

  isBlocked() {
    return this.blocked;
  }

  pause() {
    this.decks[this.active].audio.pause();
    this.emitState();
  }

  seek(seconds: number) {
    const deck = this.decks[this.active];
    if (!Number.isFinite(deck.audio.duration)) return;
    deck.audio.currentTime = Math.max(0, Math.min(seconds, deck.audio.duration - 0.15));
    this.emitState();
  }

  getPosition() {
    return this.decks[this.active].audio.currentTime || 0;
  }

  getDuration() {
    const deck = this.decks[this.active];
    return Number.isFinite(deck.audio.duration) ? deck.audio.duration : deck.duration;
  }

  isPlaying() {
    return !this.decks[this.active].audio.paused && this.decks[this.active].audio.readyState > 2;
  }

  async crossfadeTo(urls: string[], trackKey: string, seconds: number, startAt = 0) {
    const ctx = this.ensureContext();
    const from = this.active;
    const to: DeckName = from === "a" ? "b" : "a";
    const target = this.decks[to];
    target.urls = urls;
    target.urlIndex = 0;
    target.trackKey = trackKey;
    if (!urls.length) {
      this.events.onError("No playable source is available for this recording.", trackKey);
      return;
    }
    target.audio.src = urls[0];
    target.audio.playbackRate = this.settings.speed;
    target.audio.preservesPitch = this.settings.pitchPreserve;
    target.audio.currentTime = 0;
    target.audio.load();

    const start = async () => {
      try {
        await target.audio.play();
      } catch {
        /* handled by error path */
      }
      const now = ctx.currentTime;
      const fromGain = this.decks[from].deckGain;
      const toGain = target.deckGain;
      if (fromGain && toGain) {
        fromGain.gain.cancelScheduledValues(now);
        toGain.gain.cancelScheduledValues(now);
        fromGain.gain.setValueAtTime(fromGain.gain.value, now);
        toGain.gain.setValueAtTime(0.0001, now);
        const curve = (v: number) => Math.pow(v, 1.6);
        fromGain.gain.linearRampToValueAtTime(0.0001, now + seconds);
        toGain.gain.setValueCurveAtTime(
          Array.from({ length: 32 }, (_, i) => curve(i / 31) || 0.0001),
          now,
          seconds,
        );
      }
      this.active = to;
      window.setTimeout(() => {
        this.decks[from].audio.pause();
        const gain = this.decks[from].deckGain;
        if (gain) gain.gain.value = 0;
      }, seconds * 1000 + 60);
      this.emitState();
    };

    if (target.audio.readyState >= 3) await start();
    else target.audio.addEventListener("canplay", () => void start(), { once: true });
  }

  preload(urls: string[]) {
    if (!urls.length || !this.settings.gapless) return;
    const to: DeckName = this.active === "a" ? "b" : "a";
    const deck = this.decks[to];
    if (deck.trackKey && deck.audio.readyState > 0) return;
    deck.audio.src = urls[0];
    deck.audio.preload = "auto";
    deck.audio.load();
  }

  getAnalyser() {
    this.ensureContext();
    return this.analyser;
  }

  updateSettings(next: AudioSettings) {
    const prev = this.settings;
    this.settings = next;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.master) this.master.gain.setTargetAtTime(next.muted ? 0 : next.volume, now, 0.02);
    if (this.panner) this.panner.pan.setTargetAtTime(next.balance, now, 0.05);
    if (this.wetGain) this.wetGain.gain.setTargetAtTime(next.reverb * 0.9, now, 0.08);

    const preserving = next.pitchPreserve;
    const pitchFactor = preserving ? 1 : Math.pow(2, next.pitchSemitones / 12);
    for (const deck of Object.values(this.decks)) {
      if (deck.preamp) deck.preamp.gain.setTargetAtTime(this.dbToGain(next.preamp), now, 0.05);
      deck.filters.forEach((filter, i) => {
        const value = next.eqEnabled ? next.eqGains[i] ?? 0 : 0;
        filter.gain.setTargetAtTime(value, now, 0.05);
      });
      if (deck.bass) deck.bass.gain.setTargetAtTime(next.bassBoost, now, 0.05);
      if (deck.reverbSend) deck.reverbSend.gain.setTargetAtTime(next.reverb, now, 0.08);
      deck.audio.preservesPitch = preserving;
      deck.audio.playbackRate = Math.max(0.25, Math.min(3, next.speed * pitchFactor));
      if (deck.source && deck.source.numberOfOutputs > 0 && prev.mono !== next.mono) {
        // mono toggle is applied on the master chain below
      }
    }

    // Mono fold-down: route the summed signal to both channels.
    if (this.analyser && this.master) {
      try {
        this.master.channelCount = next.mono ? 1 : 2;
        this.master.channelCountMode = "explicit";
        this.master.channelInterpretation = "speakers";
      } catch {
        /* not supported */
      }
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rmsTimer);
    window.clearTimeout(this.loadTimer);
    for (const deck of Object.values(this.decks)) {
      deck.audio.pause();
      deck.audio.src = "";
    }
    void this.ctx?.close();
    this.ctx = null;
  }
}
