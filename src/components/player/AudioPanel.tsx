"use client";

import { useState } from "react";
import { usePlayer } from "@/components/providers";
import { EQ_BANDS, EQ_PRESETS, SPEED_PRESETS, type EQPresetName } from "@/components/player/engine";
import { IconCheck, IconTrash } from "@/components/ui/icons";

export function AudioPanel({ compact = false }: { compact?: boolean }) {
  const { settings, updateSettings, resetSettings, presets, savePreset, deletePreset } = usePlayer();
  const [presetName, setPresetName] = useState("");
  const [showSave, setShowSave] = useState(false);

  const setPreset = (name: Exclude<EQPresetName, "Custom">) => {
    updateSettings({ eqPreset: name, eqGains: [...EQ_PRESETS[name]], eqEnabled: name !== "Flat" ? true : settings.eqEnabled });
  };

  const setBand = (index: number, value: number) => {
    const gains = [...settings.eqGains];
    gains[index] = value;
    updateSettings({ eqGains: gains, eqPreset: "Custom", eqEnabled: true });
  };

  return (
    <div className={`space-y-6 ${compact ? "" : "max-w-[860px]"}`}>
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-[13px] font-semibold text-bone">Equalizer</h3>
            <p className="text-[11px] text-muted">10 bands, applied to every playback in this browser.</p>
          </div>
          <Toggle checked={settings.eqEnabled} onChange={(v) => updateSettings({ eqEnabled: v })} label="Enable EQ" />
        </div>

        <div className="rounded-[5px] border border-white/8 bg-surface/60 p-4">
          <div className="flex items-end justify-between gap-1.5">
            {EQ_BANDS.map((freq, i) => (
              <div key={freq} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-[9px] text-faint num">{settings.eqGains[i] > 0 ? "+" : ""}{settings.eqGains[i].toFixed(0)}</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={settings.eqGains[i]}
                  onChange={(e) => setBand(i, Number(e.target.value))}
                  disabled={!settings.eqEnabled}
                  className="h-[110px] w-full [writing-mode:vertical-lr] direction-rtl disabled:opacity-40"
                  style={{ accentColor: "#e8452c" }}
                  aria-label={`${freq} Hz gain`}
                />
                <span className="text-[9px] text-muted num">{freq >= 1000 ? `${freq / 1000}k` : freq}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {(Object.keys(EQ_PRESETS) as Exclude<EQPresetName, "Custom">[]).map((name) => (
              <button
                key={name}
                className="chip"
                data-active={settings.eqPreset === name}
                onClick={() => setPreset(name)}
              >
                {name}
              </button>
            ))}
            {settings.eqPreset === "Custom" ? <span className="chip" data-active="true">Custom</span> : null}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <Slider label={`Preamp ${settings.preamp > 0 ? "+" : ""}${settings.preamp.toFixed(1)} dB`} min={-12} max={12} step={0.5} value={settings.preamp} onChange={(v) => updateSettings({ preamp: v })} />
            <Slider label={`Bass boost ${settings.bassBoost > 0 ? "+" : ""}${settings.bassBoost.toFixed(1)} dB`} min={0} max={15} step={0.5} value={settings.bassBoost} onChange={(v) => updateSettings({ bassBoost: v })} />
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-faint">
            A limiter sits after the EQ and bass boost, so pushed settings do not clip the output.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/8 pt-4">
            {presets.map((preset) => (
              <span key={preset.name} className="flex items-center gap-1 rounded-[3px] border border-white/10 px-2 py-1 text-[11px] text-muted">
                <button
                  className="hover:text-bone"
                  onClick={() => updateSettings({ ...preset.data, eqPreset: "Custom" })}
                >
                  {preset.name}
                </button>
                <button className="text-faint hover:text-accent" onClick={() => void deletePreset(preset.name)} aria-label={`Delete ${preset.name}`}>
                  <IconTrash size={11} />
                </button>
              </span>
            ))}
            {showSave ? (
              <span className="flex items-center gap-1.5">
                <input
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name"
                  className="!w-36 !py-1 !text-[11px]"
                />
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    await savePreset(presetName);
                    setPresetName("");
                    setShowSave(false);
                  }}
                >
                  <IconCheck size={12} /> Save
                </button>
              </span>
            ) : (
              <button className="chip" onClick={() => setShowSave(true)}>
                {presets.length ? "Save another preset" : "Save current as preset"}
              </button>
            )}
            <button className="chip ml-auto" onClick={resetSettings}>
              Reset all
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-[5px] border border-white/8 bg-surface/60 p-4">
        <h3 className="mb-1 text-[13px] font-semibold text-bone">Speed and pitch</h3>
        <p className="mb-4 text-[11px] text-muted">Changes playback rate in real time. Pitch preservation is on unless you turn it off.</p>
        <div className="flex flex-wrap gap-1.5">
          <button className="chip" data-active={settings.speed === 1 && settings.reverb === 0} onClick={() => updateSettings({ speed: 1, reverb: 0, pitchSemitones: 0, pitchPreserve: true })}>
            Normal
          </button>
          {SPEED_PRESETS.map((preset) => (
            <button
              key={preset.label}
              className="chip"
              data-active={Math.abs(settings.speed - preset.speed) < 0.001 && Math.abs(settings.reverb - preset.reverb) < 0.01}
              onClick={() => updateSettings({ speed: preset.speed, reverb: preset.reverb, pitchPreserve: preset.pitchPreserve })}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Slider label={`Playback speed ${settings.speed.toFixed(2)}×`} min={0.5} max={1.5} step={0.01} value={settings.speed} onChange={(v) => updateSettings({ speed: v })} />
          <Slider label={`Reverb ${Math.round(settings.reverb * 100)}%`} min={0} max={1} step={0.01} value={settings.reverb} onChange={(v) => updateSettings({ reverb: v })} />
          <Slider label={`Pitch ${settings.pitchSemitones > 0 ? "+" : ""}${settings.pitchSemitones} st`} min={-12} max={12} step={1} value={settings.pitchSemitones} onChange={(v) => updateSettings({ pitchSemitones: v, pitchPreserve: false })} />
          <Slider label={`Crossfade ${settings.crossfadeSec}s`} min={0} max={12} step={0.5} value={settings.crossfadeSec} onChange={(v) => updateSettings({ crossfadeSec: v })} />
          <Slider label={`Balance ${settings.balance.toFixed(2)}`} min={-1} max={1} step={0.05} value={settings.balance} onChange={(v) => updateSettings({ balance: v })} />
        </div>
        <div className="mt-4 flex flex-wrap gap-5">
          <Toggle checked={settings.pitchPreserve} onChange={(v) => updateSettings({ pitchPreserve: v, pitchSemitones: 0 })} label="Preserve pitch" />
          <Toggle checked={settings.normalize} onChange={(v) => updateSettings({ normalize: v })} label="Volume normalisation" />
          <Toggle checked={settings.mono} onChange={(v) => updateSettings({ mono: v })} label="Mono audio" />
          <Toggle checked={settings.gapless} onChange={(v) => updateSettings({ gapless: v })} label="Gapless preload" />
        </div>
      </section>
    </div>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] text-muted">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" />
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 text-[11.5px] text-muted hover:text-bone"
    >
      <span className={`relative h-[16px] w-[28px] rounded-full transition-colors ${checked ? "bg-accent" : "bg-white/15"}`}>
        <span className={`absolute left-[2px] top-[2px] h-[12px] w-[12px] rounded-full bg-white transition-transform ${checked ? "translate-x-[12px]" : "translate-x-0"}`} />
      </span>
      {label}
    </button>
  );
}
