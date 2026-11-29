/*
 * Audio worklet processors for GameMaker HTML5 games.
 *
 * Newer GameMaker runtimes load "sound/worklets/audio-worklet.js" and will not play
 * audio without it. The original file was missing from this game's upload, so this
 * is a compatible replacement written from the runtime's own node setup:
 *
 *   audio-bus-input  (1 in, 2 out)  out0 = dry/bypass path, out1 = effect-chain path
 *   audio-bus-output (2 in, 1 out)  sums both inputs and applies "gain"
 *   *-processor      (1 in, 1 out)  per-effect processors with GameMaker's parameter names
 *
 * Every node stops processing when the runtime posts "kill" to its port.
 */

/* global sampleRate, registerProcessor, AudioWorkletProcessor */

function param(values, i) {
  return values.length > 1 ? values[i] : values[0];
}

class KillableProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.alive = true;
    this.port.onmessage = (e) => { if (e.data === "kill") this.alive = false; };
  }
}

const BYPASS = { name: "bypass", automationRate: "k-rate", defaultValue: 0, minValue: 0, maxValue: 1 };

// Copies input to output when an effect is bypassed (or the input is silent).
function passThrough(input, output) {
  for (let c = 0; c < output.length; c++) {
    const src = input[c] || input[0];
    if (src) output[c].set(src); else output[c].fill(0);
  }
}

/* ---------------- Buses ---------------- */

class AudioBusInput extends KillableProcessor {
  static get parameterDescriptors() { return [BYPASS]; }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const dry = outputs[0], wet = outputs[1];
    const bypassed = parameters.bypass[0] >= 0.5;
    for (let c = 0; c < dry.length; c++) {
      const src = input[c] || input[0];
      if (!src) { dry[c].fill(0); wet[c].fill(0); continue; }
      if (bypassed) { dry[c].set(src); wet[c].fill(0); }
      else { dry[c].fill(0); wet[c].set(src); }
    }
    return this.alive;
  }
}

class AudioBusOutput extends KillableProcessor {
  static get parameterDescriptors() {
    return [{ name: "gain", automationRate: "a-rate", defaultValue: 1, minValue: 0 }];
  }
  process(inputs, outputs, parameters) {
    const a = inputs[0], b = inputs[1], out = outputs[0];
    const gain = parameters.gain;
    for (let c = 0; c < out.length; c++) {
      const x = a[c] || a[0], y = b[c] || b[0], o = out[c];
      for (let i = 0; i < o.length; i++) {
        o[i] = ((x ? x[i] : 0) + (y ? y[i] : 0)) * param(gain, i);
      }
    }
    return this.alive;
  }
}

/* ---------------- Effects ---------------- */

class GainProcessor extends KillableProcessor {
  static get parameterDescriptors() {
    return [BYPASS, { name: "gain", automationRate: "a-rate", defaultValue: 0.5, minValue: 0 }];
  }
  process(inputs, outputs, p) {
    const input = inputs[0], out = outputs[0];
    if (p.bypass[0] >= 0.5 || !input.length) { passThrough(input, out); return this.alive; }
    for (let c = 0; c < out.length; c++) {
      const x = input[c] || input[0], o = out[c];
      for (let i = 0; i < o.length; i++) o[i] = x[i] * param(p.gain, i);
    }
    return this.alive;
  }
}

class BitcrusherProcessor extends KillableProcessor {
  static get parameterDescriptors() {
    return [BYPASS,
      { name: "gain", automationRate: "a-rate", defaultValue: 1, minValue: 0 },
      { name: "factor", automationRate: "k-rate", defaultValue: 20, minValue: 1, maxValue: 100 },
      { name: "resolution", automationRate: "k-rate", defaultValue: 8, minValue: 2, maxValue: 16 },
      { name: "mix", automationRate: "a-rate", defaultValue: 0.8, minValue: 0, maxValue: 1 }];
  }
  constructor() { super(); this.held = []; this.count = 0; }
  process(inputs, outputs, p) {
    const input = inputs[0], out = outputs[0];
    if (p.bypass[0] >= 0.5 || !input.length) { passThrough(input, out); return this.alive; }
    const factor = Math.max(1, Math.round(p.factor[0]));
    const steps = Math.pow(2, Math.round(p.resolution[0]) - 1);
    for (let i = 0; i < out[0].length; i++) {
      const sample = this.count === 0;
      this.count = (this.count + 1) % factor;
      for (let c = 0; c < out.length; c++) {
        const x = (input[c] || input[0])[i];
        if (sample) this.held[c] = Math.round(x * param(p.gain, i) * steps) / steps;
        const mix = param(p.mix, i);
        out[c][i] = x * (1 - mix) + (this.held[c] || 0) * mix;
      }
    }
    return this.alive;
  }
}

class DelayProcessor extends KillableProcessor {
  static get parameterDescriptors() {
    return [BYPASS,
      { name: "time", automationRate: "a-rate", defaultValue: 0.2, minValue: 0, maxValue: 5 },
      { name: "feedback", automationRate: "a-rate", defaultValue: 0.5, minValue: 0, maxValue: 1 },
      { name: "mix", automationRate: "a-rate", defaultValue: 0.35, minValue: 0, maxValue: 1 }];
  }
  constructor() {
    super();
    this.size = Math.ceil(sampleRate * 5) + 1;
    this.buffers = [];
    this.pos = 0;
  }
  process(inputs, outputs, p) {
    const input = inputs[0], out = outputs[0];
    if (p.bypass[0] >= 0.5 || !input.length) { passThrough(input, out); return this.alive; }
    for (let c = 0; c < out.length; c++) if (!this.buffers[c]) this.buffers[c] = new Float32Array(this.size);
    for (let i = 0; i < out[0].length; i++) {
      const d = Math.min(this.size - 1, Math.max(1, Math.round(param(p.time, i) * sampleRate)));
      const read = (this.pos - d + this.size) % this.size;
      for (let c = 0; c < out.length; c++) {
        const x = (input[c] || input[0])[i], buf = this.buffers[c];
        const delayed = buf[read];
        buf[this.pos] = x + delayed * param(p.feedback, i);
        const mix = param(p.mix, i);
        out[c][i] = x * (1 - mix) + delayed * mix;
      }
      this.pos = (this.pos + 1) % this.size;
    }
    return this.alive;
  }
}

// Second-order (biquad) filter used by the low-pass and high-pass processors.
function makeFilterProcessor(highPass, defaultCutoff) {
  return class extends KillableProcessor {
    static get parameterDescriptors() {
      return [BYPASS,
        { name: "cutoff", automationRate: "a-rate", defaultValue: defaultCutoff, minValue: 10, maxValue: 20000 },
        { name: "q", automationRate: "a-rate", defaultValue: 1.5, minValue: 1, maxValue: 100 }];
    }
    constructor() { super(); this.state = []; }
    process(inputs, outputs, p) {
      const input = inputs[0], out = outputs[0];
      if (p.bypass[0] >= 0.5 || !input.length) { passThrough(input, out); return this.alive; }
      const w = 2 * Math.PI * Math.min(p.cutoff[0], sampleRate * 0.45) / sampleRate;
      const alpha = Math.sin(w) / (2 * p.q[0]);
      const cos = Math.cos(w);
      const a0 = 1 + alpha;
      const b1 = (highPass ? -(1 + cos) : (1 - cos)) / a0;
      const b0 = (highPass ? (1 + cos) / 2 : (1 - cos) / 2) / a0;
      const b2 = b0, a1 = (-2 * cos) / a0, a2 = (1 - alpha) / a0;
      for (let c = 0; c < out.length; c++) {
        const x = input[c] || input[0], o = out[c];
        const s = this.state[c] || (this.state[c] = [0, 0, 0, 0]);
        for (let i = 0; i < o.length; i++) {
          const y = b0 * x[i] + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3];
          s[1] = s[0]; s[0] = x[i]; s[3] = s[2]; s[2] = y;
          o[i] = y;
        }
      }
      return this.alive;
    }
  };
}

// Small comb-filter reverb (Schroeder style).
class Reverb1Processor extends KillableProcessor {
  static get parameterDescriptors() {
    return [BYPASS,
      { name: "size", automationRate: "k-rate", defaultValue: 0.7, minValue: 0, maxValue: 1 },
      { name: "damp", automationRate: "k-rate", defaultValue: 0.1, minValue: 0, maxValue: 1 },
      { name: "mix", automationRate: "a-rate", defaultValue: 0.35, minValue: 0, maxValue: 1 }];
  }
  constructor() {
    super();
    const scale = sampleRate / 44100;
    this.lengths = [1116, 1188, 1277, 1356].map((n) => Math.round(n * scale));
    this.combs = [];
  }
  process(inputs, outputs, p) {
    const input = inputs[0], out = outputs[0];
    if (p.bypass[0] >= 0.5 || !input.length) { passThrough(input, out); return this.alive; }
    const feedback = 0.7 + 0.28 * p.size[0];
    const damp = p.damp[0];
    for (let c = 0; c < out.length; c++) {
      if (!this.combs[c]) this.combs[c] = this.lengths.map((n) => ({ buf: new Float32Array(n), pos: 0, last: 0 }));
      const x = input[c] || input[0], o = out[c], combs = this.combs[c];
      for (let i = 0; i < o.length; i++) {
        let wet = 0;
        for (const cb of combs) {
          const y = cb.buf[cb.pos];
          cb.last = y * (1 - damp) + cb.last * damp;
          cb.buf[cb.pos] = x[i] + cb.last * feedback;
          cb.pos = (cb.pos + 1) % cb.buf.length;
          wet += y;
        }
        const mix = param(p.mix, i);
        o[i] = x[i] * (1 - mix) + wet * 0.25 * mix;
      }
    }
    return this.alive;
  }
}

class TremoloProcessor extends KillableProcessor {
  static get parameterDescriptors() {
    return [BYPASS,
      { name: "rate", automationRate: "a-rate", defaultValue: 5, minValue: 0, maxValue: 20 },
      { name: "intensity", automationRate: "a-rate", defaultValue: 1, minValue: 0, maxValue: 1 },
      { name: "offset", automationRate: "a-rate", defaultValue: 0, minValue: 0, maxValue: 1 },
      { name: "shape", automationRate: "k-rate", defaultValue: 0, minValue: 0, maxValue: 4 }];
  }
  constructor() { super(); this.phase = 0; }
  lfo(phase, shape) {
    const t = phase - Math.floor(phase);
    switch (Math.round(shape)) {
      case 1: return t < 0.5 ? 1 : 0;                 // square
      case 2: return 1 - Math.abs(2 * t - 1);         // triangle
      case 3: return t;                               // sawtooth
      case 4: return 1 - t;                           // inverse sawtooth
      default: return 0.5 + 0.5 * Math.sin(2 * Math.PI * t); // sine
    }
  }
  process(inputs, outputs, p) {
    const input = inputs[0], out = outputs[0];
    if (p.bypass[0] >= 0.5 || !input.length) { passThrough(input, out); return this.alive; }
    for (let i = 0; i < out[0].length; i++) {
      for (let c = 0; c < out.length; c++) {
        const phase = this.phase + (c === 1 ? param(p.offset, i) : 0);
        const g = 1 - param(p.intensity, i) * (1 - this.lfo(phase, p.shape[0]));
        out[c][i] = (input[c] || input[0])[i] * g;
      }
      this.phase += param(p.rate, i) / sampleRate;
      if (this.phase > 1) this.phase -= 1;
    }
    return this.alive;
  }
}

registerProcessor("audio-bus-input", AudioBusInput);
registerProcessor("audio-bus-output", AudioBusOutput);
registerProcessor("bitcrusher-processor", BitcrusherProcessor);
registerProcessor("delay-processor", DelayProcessor);
registerProcessor("gain-processor", GainProcessor);
registerProcessor("hpf2-processor", makeFilterProcessor(true, 1500));
registerProcessor("lpf2-processor", makeFilterProcessor(false, 500));
registerProcessor("reverb1-processor", Reverb1Processor);
registerProcessor("tremolo-processor", TremoloProcessor);
