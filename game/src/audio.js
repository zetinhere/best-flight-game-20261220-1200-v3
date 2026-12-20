// Emberwing audio: every sound is synthesised in WebAudio — wind over
// wings, the great flap, fire-breath roar, beacon chimes, ballista
// thunks and a slow dusk pad. No files, no network; starts on the first
// key or click so browsers let it speak.

export class EmberAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.windGain = null;
    this.fireGain = null;
    this.padTimer = 0;
    this.chord = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(ctx.destination);
    // shared noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // pinkish
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    // wind loop, gain follows airspeed
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf; wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass"; windFilter.frequency.value = 520; windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
    wind.connect(windFilter).connect(this.windGain).connect(this.master);
    wind.start();
    this.windFilter = windFilter;
    // fire-breath loop, gain follows the breath
    const fire = ctx.createBufferSource();
    fire.buffer = this.noiseBuf; fire.loop = true; fire.playbackRate.value = 0.72;
    const fireFilter = ctx.createBiquadFilter();
    fireFilter.type = "lowpass"; fireFilter.frequency.value = 900;
    this.fireGain = ctx.createGain(); this.fireGain.gain.value = 0.0;
    fire.connect(fireFilter).connect(this.fireGain).connect(this.master);
    fire.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.85;
  }

  // per-frame: wind by speed, fire by breath, slow pad chords
  update(dt, speed, breathing, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const wind = flying ? Math.min(0.5, 0.04 + speed * 0.0075) : 0.015;
    this.windGain.gain.setTargetAtTime(wind, t, 0.18);
    this.windFilter.frequency.setTargetAtTime(340 + speed * 16, t, 0.25);
    this.fireGain.gain.setTargetAtTime(breathing ? 0.55 : 0.0, t, breathing ? 0.05 : 0.12);
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      this.padTimer = 7.5;
      this.padChord();
    }
  }

  padChord() {
    // A-minor dusk progression, soft detuned triangles through a lowpass
    const chords = [[110, 164.8, 261.6], [87.3, 130.8, 220], [98, 146.8, 246.9], [110, 164.8, 329.6]];
    const notes = chords[this.chord++ % chords.length];
    const ctx = this.ctx, t = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass"; filter.frequency.value = 720;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.045, t + 2.2);
    gain.gain.linearRampToValueAtTime(0, t + 8.4);
    filter.connect(gain).connect(this.master);
    for (const f of notes) {
      for (const det of [-4, 4]) {
        const osc = ctx.createOscillator();
        osc.type = "triangle"; osc.frequency.value = f; osc.detune.value = det;
        osc.connect(filter); osc.start(t); osc.stop(t + 8.6);
      }
    }
  }

  blip(freq, dur, type = "sine", vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur, freq, vol, type = "bandpass") {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  flap() { this.noiseBurst(0.34, 300, 0.20, "lowpass"); }
  roar() { this.blip(82, 0.9, "sawtooth", 0.10, 49); this.noiseBurst(0.8, 480, 0.14, "lowpass"); }
  beaconLit() {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.blip(f, 1.1, "sine", 0.13, null, i * 0.09));
    this.noiseBurst(0.7, 1400, 0.06, "highpass");
  }
  ballista() { this.noiseBurst(0.16, 180, 0.22, "lowpass"); this.blip(140, 0.22, "square", 0.05, 70); }
  hit() { this.blip(196, 0.4, "sawtooth", 0.16, 98); this.noiseBurst(0.3, 700, 0.16); }
  nearMiss() { this.noiseBurst(0.22, 1900, 0.10); }
  stall() { this.blip(880, 0.14, "square", 0.045); }
  land() { this.noiseBurst(0.5, 220, 0.18, "lowpass"); [392, 523.3, 659.3].forEach((f, i) => this.blip(f, 1.2, "sine", 0.12, null, 0.12 + i * 0.11)); }
  crash() { this.noiseBurst(1.1, 160, 0.4, "lowpass"); this.blip(110, 1.2, "sawtooth", 0.18, 36); }
  ui() { this.blip(660, 0.09, "sine", 0.07); }
}
