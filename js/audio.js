// MusicDirector: spielt Abschnitte aus mehreren Songs sample-genau
// (Web Audio API) mit Loop-Punkten und Crossfades. Dazu ein paar
// synthetische Soundeffekte (Schüsse, Treffer, Explosionen).
export class MusicDirector {
  constructor(cfg) {
    this.cfg = cfg;
    this.buffers = {};   // trackName -> AudioBuffer
    this.current = null; // { name, src, gain, startedAt, section }
    this.status = 'loading'; // loading | ready | placeholder | error
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0; // startet still, die Räume regeln hoch
      this.duck = this.ctx.createGain(); // senkt die Spielmusik ab (ELE SPONGEBOB)
      this.master.connect(this.duck).connect(this.ctx.destination);
      this.eleGain = this.ctx.createGain();
      this.eleGain.gain.value = 0;
      this.eleGain.connect(this.ctx.destination);
      this.eleSrc = null;
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.35;
      this.sfxGain.connect(this.ctx.destination);
      this.noise = this.makeNoise();
    } catch (e) {
      this.ctx = null;
      this.status = 'error';
    }
  }

  async load() {
    if (!this.ctx) return;
    let missing = 0;
    await Promise.all(Object.entries(this.cfg.tracks).map(async ([name, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        this.buffers[name] = await this.ctx.decodeAudioData(await res.arrayBuffer());
      } catch (e) {
        console.warn(`[STREAMSLANDER] ${url} fehlt, nutze Platzhalter-Beeps:`, e.message);
        this.buffers[name] = this.makePlaceholder(name);
        missing++;
      }
    }));
    this.status = missing ? 'placeholder' : 'ready';
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  now() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }

  // Spielt einen Abschnitt. opts: { fade, at, restart, offset }
  // Gibt die Audio-Zeit zurück, zu der der Abschnitt (bei Offset 0) begonnen hätte.
  play(name, opts = {}) {
    const fade = opts.fade ?? this.cfg.crossfade;
    const offset = opts.offset ?? 0;
    const when = Math.max(opts.at ?? this.now(), this.now());
    const s = this.cfg.sections[name];
    const buffer = s && this.buffers[s.track];
    if (!this.ctx || !buffer) return when - offset;
    if (!opts.restart && this.current && this.current.name === name) return this.current.startedAt;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    if (s.loop) {
      src.loop = true;
      src.loopStart = s.start;
      src.loopEnd = s.end;
    }
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(s.gain ?? 1, when + Math.max(fade, 0.01));
    src.connect(gain).connect(this.master);
    if (s.loop) src.start(when, s.start + offset);
    else src.start(when, s.start + offset, s.end - s.start - offset);

    this.fadeOut(this.current, fade, when);
    this.current = { name, src, gain, startedAt: when - offset, section: s };
    return when - offset;
  }

  stop(fade = 0.3) {
    this.fadeOut(this.current, fade, this.now());
    this.current = null;
  }

  fadeOut(track, fade, when) {
    if (!track) return;
    const g = track.gain.gain;
    const f = Math.max(fade, 0.01);
    g.cancelScheduledValues(when);
    g.setValueAtTime(when > this.now() ? (track.section.gain ?? 1) : g.value, when);
    g.linearRampToValueAtTime(0, when + f);
    try { track.src.stop(when + f + 0.05); } catch (e) { /* schon gestoppt */ }
  }

  // ELE SPONGEBOB blendet ein (Spielmusik wird leise) bzw. wieder aus
  ele(on) {
    if (!this.ctx) return;
    const s = this.cfg.sections.ele, buffer = s && this.buffers[s.track];
    if (!buffer) return;
    const t = this.now();
    if (on) {
      if (this.eleSrc) { try { this.eleSrc.stop(); } catch (e) { /* egal */ } }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = s.start;
      src.loopEnd = s.end;
      src.connect(this.eleGain);
      src.start(t, s.start);
      this.eleSrc = src;
      this.eleGain.gain.cancelScheduledValues(t);
      this.eleGain.gain.setValueAtTime(this.eleGain.gain.value, t);
      this.eleGain.gain.linearRampToValueAtTime(this.cfg.eleVolume * (s.gain ?? 1), t + 1.4);
      this.duck.gain.cancelScheduledValues(t);
      this.duck.gain.setValueAtTime(this.duck.gain.value, t);
      this.duck.gain.linearRampToValueAtTime(0.05, t + 1.4);
    } else {
      this.eleGain.gain.cancelScheduledValues(t);
      this.eleGain.gain.setValueAtTime(this.eleGain.gain.value, t);
      this.eleGain.gain.linearRampToValueAtTime(0, t + 1);
      this.duck.gain.cancelScheduledValues(t);
      this.duck.gain.setValueAtTime(this.duck.gain.value, t);
      this.duck.gain.linearRampToValueAtTime(1, t + 1);
      const src = this.eleSrc;
      this.eleSrc = null;
      if (src) try { src.stop(t + 1.05); } catch (e) { /* egal */ }
    }
  }

  // Aktueller Beat im Kampf-Abschnitt (für Flashes im Takt) oder null
  beat() {
    const c = this.current;
    if (!c || !c.section.bpm || !this.ctx) return null;
    const len = c.section.end - c.section.start;
    let pos = this.now() - c.startedAt;
    if (pos < 0) return null;
    if (c.section.loop) pos %= len;
    const b = (pos - c.section.beat0) / (60 / c.section.bpm);
    return b < 0 ? null : Math.floor(b);
  }

  // ELE-SPONGEBOB-Gag: die Musik eiert kurz
  wobble(dur = 2.4) {
    if (!this.ctx || !this.current) return;
    const r = this.current.src.playbackRate;
    const t = this.now();
    r.cancelScheduledValues(t);
    r.setValueCurveAtTime(new Float32Array([1, 0.82, 1.12, 0.74, 1.08, 0.9, 1]), t, dur);
  }

  setVolume(v, smooth = 0.6) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(v, this.now(), smooth);
  }

  // Aktuelle Position im Song (für das Debug-Overlay)
  position() {
    const c = this.current;
    if (!c) return null;
    const elapsed = Math.max(0, this.now() - c.startedAt);
    const len = c.section.end - c.section.start;
    const pos = c.section.loop ? elapsed % len : Math.min(elapsed, len);
    return c.section.start + pos;
  }

  // ---------------------------------------------------------- Soundeffekte
  sfx(kind) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.now();
    const ctx = this.ctx;
    const env = (node, peak, dur) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      node.connect(g).connect(this.sfxGain);
      return g;
    };
    const osc = (type, f0, f1, dur, peak) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      env(o, peak, dur);
      o.start(t);
      o.stop(t + dur + 0.02);
    };
    const noise = (dur, peak, freq) => {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(80, t + dur);
      n.connect(f);
      env(f, peak, dur);
      n.start(t, Math.random() * 0.5);
      n.stop(t + dur + 0.02);
    };
    switch (kind) {
      case 'blaster': osc('square', 900, 220, 0.07, 0.25); break;
      case 'shotgun': noise(0.18, 0.9, 3000); osc('square', 200, 60, 0.12, 0.3); break;
      case 'rocket': noise(0.3, 0.4, 1500); osc('sawtooth', 300, 80, 0.25, 0.2); break;
      case 'boom': noise(0.6, 1.2, 1800); osc('sine', 120, 30, 0.5, 0.8); break;
      case 'hit': osc('triangle', 1400, 900, 0.05, 0.2); break;
      case 'shield': osc('sine', 2200, 1800, 0.06, 0.15); break;
      case 'hurt': osc('sawtooth', 220, 70, 0.25, 0.4); noise(0.15, 0.4, 900); break;
      case 'charge': osc('sawtooth', 120, 900, 0.9, 0.12); break;
      case 'laser': noise(0.35, 0.7, 5000); osc('square', 1600, 200, 0.35, 0.2); break;
      case 'pickup': osc('square', 600, 1600, 0.18, 0.2); break;
      case 'thunder': noise(2.2, 0.9, 520); osc('sine', 55, 28, 1.6, 0.5); break;
      case 'crack': noise(0.3, 1.1, 7000); noise(1.6, 0.9, 700); osc('sine', 70, 25, 1.2, 0.6); break;
      case 'phase': osc('sawtooth', 80, 40, 1.2, 0.5); noise(1.0, 0.6, 600); break;
    }
  }

  makeNoise() {
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Platzhalter, falls ein Song fehlt: jeder Abschnitt hat seinen eigenen Beep.
  makePlaceholder(track) {
    const sr = 22050;
    const secs = Object.values(this.cfg.sections).filter(s => s.track === track);
    const total = Math.ceil(Math.max(...secs.map(s => s.end)) + 2);
    const buf = this.ctx.createBuffer(1, sr * total, sr);
    const d = buf.getChannelData(0);
    secs.forEach((s, k) => {
      const f = 220 * Math.pow(1.25, k), step = Math.max(0.25, 1 / (k + 1));
      for (let t = s.start; t < s.end - 0.1; t += step) {
        const i0 = Math.floor(t * sr), n = Math.floor(0.09 * sr);
        for (let i = 0; i < n && i0 + i < d.length; i++) {
          const tt = i / sr;
          d[i0 + i] += Math.sin(2 * Math.PI * f * tt) * Math.exp(-tt * 35) * 0.35;
        }
      }
    });
    return buf;
  }
}
