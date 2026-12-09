// All sound is made live with the Web Audio API, so there are no audio files to load.
// Three volume buses (master, music, effects) are saved between visits.

export interface AudioSettings { master: number; music: number; sfx: number; shake: number }
const KEY = 'bc-audio';
const DEFAULTS: AudioSettings = { master: 0.8, music: 0.5, sfx: 0.85, shake: 1 };

export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export interface OscOpts {
  f: number; f2?: number; slide?: number; type?: OscillatorType; t?: number; dur: number; vol: number;
  a?: number; hold?: number; dest?: AudioNode; pan?: number; verb?: number; lp?: number; lp2?: number; hp?: number; q?: number;
  detune?: number; drive?: number; vib?: [number, number];
}
export interface NoiseOpts {
  t?: number; dur: number; vol: number; a?: number; hold?: number; type?: BiquadFilterType; f: number; f2?: number; q?: number;
  dest?: AudioNode; pan?: number; verb?: number; rate?: number; trem?: [number, number];
}

export class Engine {
  ctx: AudioContext | null = null;
  master!: GainNode; musicBus!: GainNode; sfxBus!: GainNode; verbIn!: GainNode;
  noiseBuf!: AudioBuffer;
  private driveCurve!: Float32Array<ArrayBuffer>;
  settings: AudioSettings;
  private ready: (() => void)[] = [];
  private loops = new Map<string, () => void>();

  constructor() {
    let s: Partial<AudioSettings> = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
    this.settings = { ...DEFAULTS, ...s };
  }

  /** Browsers only allow sound after the player clicks or presses a key. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      const ctx: AudioContext = new AC({ latencyHint: 'interactive' });
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      this.master = ctx.createGain(); this.master.connect(comp); comp.connect(ctx.destination);
      this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master);
      // a small room reverb, shared by everything
      const verb = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 2.2);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
      verb.buffer = ir;
      this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.32;
      this.verbIn.connect(verb); verb.connect(this.master);
      const nlen = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
      const nd = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 4); }
      this.driveCurve = curve;
      this.apply();
      const r = this.ready; this.ready = [];
      r.forEach(f => f());
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  whenReady(f: () => void) { if (this.ctx) f(); else this.ready.push(f); }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  set<K extends keyof AudioSettings>(k: K, v: AudioSettings[K]) {
    this.settings[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
    this.apply();
  }

  private apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.settings;
    // squared so the sliders feel even to the ear
    this.master.gain.setTargetAtTime(s.master * s.master, t, 0.03);
    this.musicBus.gain.setTargetAtTime(s.music * s.music * 0.7, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(s.sfx * s.sfx, t, 0.03);
  }

  private route(node: AudioNode, o: { dest?: AudioNode; pan?: number; verb?: number }) {
    const ctx = this.ctx!;
    let out: AudioNode = node;
    if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      node.connect(p); out = p;
    }
    out.connect(o.dest ?? this.sfxBus);
    if (o.verb) {
      const s = ctx.createGain(); s.gain.value = o.verb;
      out.connect(s); s.connect(this.verbIn);
    }
  }

  private env(g: GainNode, t: number, vol: number, a: number, hold: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    if (hold > 0) g.gain.setValueAtTime(vol, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + hold + 0.01, dur));
  }

  osc(o: OscOpts) {
    const ctx = this.ctx; if (!ctx) return;
    const t = o.t ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + (o.slide ?? o.dur));
    if (o.detune) osc.detune.value = o.detune;
    let node: AudioNode = osc;
    if (o.vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + o.dur + 0.1);
    }
    if (o.drive) {
      const pre = ctx.createGain(); pre.gain.value = o.drive;
      const ws = ctx.createWaveShaper(); ws.curve = this.driveCurve;
      node.connect(pre); pre.connect(ws); node = ws;
    }
    if (o.lp) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 0.7;
      f.frequency.setValueAtTime(o.lp, t);
      if (o.lp2) f.frequency.exponentialRampToValueAtTime(o.lp2, t + o.dur);
      node.connect(f); node = f;
    }
    if (o.hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; node.connect(f); node = f; }
    const g = ctx.createGain();
    this.env(g, t, o.vol, o.a ?? 0.004, o.hold ?? 0, o.dur);
    node.connect(g);
    this.route(g, o);
    osc.start(t); osc.stop(t + o.dur + 0.05);
  }

  noise(o: NoiseOpts) {
    const ctx = this.ctx; if (!ctx) return;
    const t = o.t ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    if (o.rate) src.playbackRate.value = o.rate;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    src.connect(f);
    const g = ctx.createGain();
    this.env(g, t, o.vol, o.a ?? 0.004, o.hold ?? 0, o.dur);
    let node: AudioNode = f;
    if (o.trem) {
      const tg = ctx.createGain(); tg.gain.value = 0.5;
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.trem[0]; lg.gain.value = o.trem[1] * 0.5;
      lfo.connect(lg); lg.connect(tg.gain); lfo.start(t); lfo.stop(t + o.dur + 0.1);
      f.connect(tg); node = tg;
    }
    node.connect(g);
    this.route(g, o);
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.05);
  }

  /**
   * A rough singing or shouting voice: a buzzy source shaped by vowel filters (formants).
   * pitch is a list of [seconds, Hz] points.
   */
  voice(o: { t?: number; dur: number; vol: number; pitch: [number, number][]; formants: [number, number, number][];
    drive?: number; breath?: number; pan?: number; verb?: number; vib?: [number, number]; a?: number; dest?: AudioNode }) {
    const ctx = this.ctx; if (!ctx) return;
    const t = o.t ?? ctx.currentTime;
    const src = ctx.createOscillator(); src.type = 'sawtooth';
    src.frequency.setValueAtTime(o.pitch[0][1], t);
    for (const [at, f] of o.pitch.slice(1)) src.frequency.linearRampToValueAtTime(f, t + at);
    if (o.vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      lfo.connect(lg); lg.connect(src.frequency); lfo.start(t); lfo.stop(t + o.dur + 0.1);
    }
    let source: AudioNode = src;
    if (o.drive) {
      const pre = ctx.createGain(); pre.gain.value = o.drive;
      const ws = ctx.createWaveShaper(); ws.curve = this.driveCurve;
      src.connect(pre); pre.connect(ws); source = ws;
    }
    const sum = ctx.createGain(); sum.gain.value = 1;
    for (const [f, q, gain] of o.formants) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      source.connect(bp); bp.connect(g); g.connect(sum);
    }
    if (o.breath) {
      const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.6;
      const g = ctx.createGain(); g.gain.value = o.breath;
      n.connect(bp); bp.connect(g); g.connect(sum);
      n.start(t, Math.random()); n.stop(t + o.dur + 0.05);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(o.vol, t + (o.a ?? 0.06));
    env.gain.setValueAtTime(o.vol, t + o.dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    sum.connect(env);
    this.route(env, o);
    src.start(t); src.stop(t + o.dur + 0.05);
  }

  /** A held sound such as Ben's beam. Starting the same key again does nothing until it is stopped. */
  loop(key: string, build: (ctx: AudioContext, out: GainNode) => (() => void)) {
    if (!this.ctx || this.loops.has(key)) return;
    const g = this.ctx.createGain(); g.gain.value = 0.0001;
    g.gain.setTargetAtTime(1, this.ctx.currentTime, 0.02);
    g.connect(this.sfxBus);
    const stopInner = build(this.ctx, g);
    this.loops.set(key, () => {
      const t = this.ctx!.currentTime;
      g.gain.setTargetAtTime(0.0001, t, 0.04);
      setTimeout(() => { stopInner(); g.disconnect(); }, 300);
    });
  }
  stopLoop(key: string) { const s = this.loops.get(key); if (s) { s(); this.loops.delete(key); } }
  stopAllLoops() { for (const k of [...this.loops.keys()]) this.stopLoop(k); }
}

export const engine = new Engine();
