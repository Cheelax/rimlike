// SPDX-License-Identifier: MIT
// Synthèse locale. Un souffle filtré pour le vent et les précipitations,
// de brèves résonances pour les outils, deux notes pour les alertes.
import { events, Limiter, type Cue } from "./cues";
import type { SoundSettings } from "../settings";

const motifs: Record<Cue, number[]> = {
  raid: [196, 147], down: [440, 294], death: [220, 131], fire: [523, 698],
  trade: [392, 494], level: [659, 880], safe: [294, 440], hurt: [330], hit: [98],
  axe: [142], pick: [1140], hammer: [325],
};

export class Soundscape {
  private master: GainNode;
  private wind: BiquadFilterNode;
  private air: GainNode;
  private limiter = new Limiter();
  private voices = new Set<OscillatorNode>();
  private volume = 0;
  private climate = -1;

  constructor(private ctx: AudioContext) {
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    this.wind = ctx.createBiquadFilter();
    this.air = ctx.createGain();
    this.air.gain.value = 0;
    source.connect(this.wind).connect(this.air).connect(this.master);
    source.start();
  }

  resume() {
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
  }

  configure(settings: SoundSettings) {
    this.volume = document.hidden || settings.muted ? 0 : settings.volume / 100;
    this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.012);
    if (!this.volume) this.stop();
  }

  stop() {
    for (const voice of this.voices) voice.stop();
    this.voices.clear();
    this.air.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    this.limiter = new Limiter();
    this.climate = -1;
  }

  ambience(weather: number, time: number) {
    if (!this.volume) return;
    const night = time < 0.25 || time > 0.8;
    const key = weather * 2 + Number(night);
    if (this.climate === key) return;
    this.climate = key;
    const hz = [680, 3400, 2100, 380][weather] ?? 680;
    const level = [0.055, 0.08, 0.13, 0.07][weather] ?? 0.055;
    this.wind.frequency.setTargetAtTime(hz * (night ? 0.6 : 1), this.ctx.currentTime, 0.6);
    this.air.gain.setTargetAtTime(level * (night ? 0.7 : 1), this.ctx.currentTime, 0.6);
  }

  event(kind: number) {
    const cue = events[kind as keyof typeof events];
    if (cue) this.play(cue);
  }

  play = (cue: Cue) => {
    const ctx = this.ctx;
    if (!this.volume || ctx.state !== "running" || !this.limiter.allow(cue, ctx.currentTime)) return;
    const notes = motifs[cue];
    const short = notes.length === 1;
    const duration = short ? 0.13 : 0.35;
    for (const [i, hz] of notes.entries()) {
      if (this.voices.size >= 6) break;
      const start = ctx.currentTime + i * 0.18;
      const osc = ctx.createOscillator();
      osc.type = cue === "raid" || short ? "triangle" : "sine";
      osc.frequency.setValueAtTime(hz, start);
      if (short) osc.frequency.exponentialRampToValueAtTime(hz * 0.55, start + duration);
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(short ? 0.085 : 0.15, start + (short ? 0.003 : 0.02));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(envelope).connect(this.master);
      this.voices.add(osc);
      osc.onended = () => this.voices.delete(osc);
      osc.start(start);
      osc.stop(start + duration);
    }
  };

  close() {
    void this.ctx.close().catch(() => {});
  }
}
