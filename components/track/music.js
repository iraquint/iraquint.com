// The soundtrack: an original 80s training-montage cue, synthesised live with
// Web Audio. No audio files. It follows the race:
//
//   intro    heartbeat kick and a dark pad while the camera circles
//   set      a noise riser on "Set"
//   drive    full band from "Go". A 16-bar form: four bars of riff (big
//            unison power-chord hits with rests, brass on the long ones,
//            a snare roll into the drop), then twelve bars of groove
//   anthem   drive plus a brass lead, from the second split on
//   victory  a major-key lift after the finish line
//
// Gates get a crash; the finish gets a brass hit and a crowd roar.
//
// Browsers only start audio after a click or key press, so `enable()` must be
// called from one. Everything is scheduled a little ahead on the audio clock,
// so timing holds even when the main thread is busy rendering.

// Montage tempo: a heavy, determined stride rather than a dance beat.
const BPM = 109;
const S16 = 60 / BPM / 4;
const LOOKAHEAD = 0.14;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// C minor: Cm, Ab, Eb, Bb. Then the victory turn: Ab, Bb, C, C (major).
const DRIVE = [
  { root: 36, triad: [0, 3, 7] },
  { root: 32, triad: [0, 4, 7] },
  { root: 39, triad: [0, 4, 7] },
  { root: 34, triad: [0, 4, 7] },
];
const VICTORY = [
  { root: 32, triad: [0, 4, 7] },
  { root: 34, triad: [0, 4, 7] },
  { root: 36, triad: [0, 4, 7] },
  { root: 36, triad: [0, 4, 7] },
];

// Lead line over the four drive bars: [step, midi, length in 16ths].
const LEAD = [
  [
    [0, 67, 6],
    [6, 70, 2],
    [8, 72, 8],
  ],
  [
    [0, 72, 4],
    [4, 75, 4],
    [8, 74, 6],
    [14, 72, 2],
  ],
  [
    [0, 70, 6],
    [6, 72, 2],
    [8, 74, 4],
    [12, 75, 4],
  ],
  [
    [0, 74, 12],
    [12, 70, 2],
    [14, 74, 2],
  ],
];
const VICTORY_LEAD = [
  [
    [0, 72, 8],
    [8, 75, 4],
    [12, 77, 4],
  ],
  [
    [0, 79, 12],
    [12, 77, 2],
    [14, 79, 2],
  ],
  [
    [0, 79, 4],
    [4, 76, 4],
    [8, 84, 8],
  ],
  [[0, 84, 16]],
];

// The riff: a long hit, two quick steps up, then a held chord, over Cm, Ab,
// F, and a held G that rolls back into the groove. [step, midi, length].
const RIFF = [
  [
    [0, 36, 3],
    [6, 39, 1],
    [7, 41, 1],
    [8, 43, 6],
  ],
  [
    [0, 32, 3],
    [6, 31, 1],
    [7, 29, 1],
    [8, 27, 6],
  ],
  [
    [0, 29, 3],
    [6, 31, 1],
    [7, 32, 1],
    [8, 34, 4],
    [12, 36, 4],
  ],
  [[0, 31, 8]],
];

// Power-chord stabs: [step, length in 16ths]. Short ones are palm-muted chugs.
const STABS = [
  [0, 2],
  [3, 1],
  [6, 2],
  [8, 1],
  [10, 2],
  [13, 1],
  [14, 1],
];

export function createSoundtrack() {
  let ctx = null;
  let out, bus, verb, verbSend, noise, shapers;
  let enabled = false;
  let timer = null;
  let nextTime = 0;
  let step = 0;
  let bar = 0;
  let mode = "intro";
  let pending = null;
  let lastStop = -1;
  let wasFinished = false;
  let lastPhase = "";
  let lead = false;

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    out = ctx.createGain();
    out.gain.value = 0;
    out.connect(comp).connect(ctx.destination);

    // Master low-pass: closed and murky in the intro, wide open at the start.
    bus = ctx.createBiquadFilter();
    bus.type = "lowpass";
    bus.frequency.value = 900;
    bus.Q.value = 0.7;
    bus.connect(out);

    // A big 80s room: generated impulse, stereo, about two seconds.
    verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    verb.buffer = ir;
    verbSend = ctx.createGain();
    verbSend.gain.value = 0.32;
    verbSend.connect(verb).connect(bus);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // Two distorted guitars, hard left and right: a wall, not a line.
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 7);
    }
    shapers = [-0.75, 0.75].map((p) => {
      const sh = ctx.createWaveShaper();
      sh.curve = curve;
      sh.oversample = "2x";
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = 2800;
      const body = ctx.createBiquadFilter();
      body.type = "peaking";
      body.frequency.value = 180;
      body.gain.value = 5;
      const g = ctx.createGain();
      g.gain.value = 0.15;
      const pan = ctx.createStereoPanner();
      pan.pan.value = p;
      sh.connect(tone).connect(body).connect(g).connect(pan).connect(bus);
      g.connect(verbSend);
      return sh;
    });

    document.addEventListener("visibilitychange", onVisibility);
  }

  function onVisibility() {
    if (!ctx || !enabled) return;
    if (document.hidden) ctx.suspend();
    else {
      ctx.resume();
      nextTime = ctx.currentTime + 0.05;
    }
  }

  // ------------------------------------------------------------ voices

  function env(g, t, peak, attack, hold, release) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  }

  function noiseSrc(t, dur) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur);
    return s;
  }

  function kick(t, vel = 1) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    env(g, t, 0.9 * vel, 0.003, 0.02, 0.32);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.4);
  }

  function snare(t, vel = 1) {
    const n = noiseSrc(t, 0.3);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1900;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    env(g, t, 0.55 * vel, 0.002, 0.03, 0.2);
    n.connect(bp).connect(g);
    g.connect(bus);
    g.connect(verbSend);
    g.connect(verbSend);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    env(og, t, 0.35 * vel, 0.002, 0.01, 0.1);
    o.connect(og).connect(bus);
    o.start(t);
    o.stop(t + 0.15);
  }

  function hat(t, open = false, vel = 1) {
    const n = noiseSrc(t, open ? 0.35 : 0.06);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 8000;
    const g = ctx.createGain();
    env(g, t, (open ? 0.12 : 0.08) * vel, 0.001, 0.005, open ? 0.28 : 0.04);
    n.connect(hp).connect(g).connect(bus);
  }

  function tom(t, midi) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(mtof(midi + 12), t);
    o.frequency.exponentialRampToValueAtTime(mtof(midi), t + 0.15);
    env(g, t, 0.5, 0.003, 0.02, 0.3);
    o.connect(g);
    g.connect(bus);
    g.connect(verbSend);
    o.start(t);
    o.stop(t + 0.4);
  }

  function crash(t, vel = 1) {
    const n = noiseSrc(t, 2.2);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 4500;
    const g = ctx.createGain();
    env(g, t, 0.22 * vel, 0.002, 0.05, 1.8);
    n.connect(hp).connect(g);
    g.connect(bus);
    g.connect(verbSend);
  }

  function bass(t, midi, len) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 0.12);
    const g = ctx.createGain();
    env(g, t, 0.34, 0.004, len * 0.5, len * 0.4);
    o.connect(lp).connect(g).connect(bus);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  function stab(t, root, len, vel = 1) {
    // Root, fifth, octave, plus the low root an octave down for weight.
    for (const iv of [0, 12, 19, 24]) {
      [-11, 11].forEach((det, side) => {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(root + iv);
        o.detune.value = det;
        const g = ctx.createGain();
        env(g, t, (iv === 0 ? 0.14 : 0.22) * vel, 0.004, len * 0.6, Math.max(0.05, len * 0.4));
        o.connect(g).connect(shapers[side]);
        o.start(t);
        o.stop(t + len + 0.1);
      });
    }
  }

  function brass(t, midi, len, vel = 1) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.exponentialRampToValueAtTime(3800, t + 0.06);
    lp.frequency.exponentialRampToValueAtTime(1900, t + 0.35);
    env(g, t, 0.16 * vel, 0.03, Math.max(0.01, len - 0.1), 0.22);
    lp.connect(g);
    g.connect(bus);
    g.connect(verbSend);
    // Vibrato that eases in on held notes.
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.5;
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(14, t + Math.min(0.6, len));
    lfo.connect(lfoGain);
    lfo.start(t);
    lfo.stop(t + len + 0.3);
    for (const [type, det] of [
      ["sawtooth", -7],
      ["sawtooth", 7],
      ["square", -1200],
    ]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = mtof(midi);
      o.detune.value = det;
      lfoGain.connect(o.detune);
      o.connect(lp);
      o.start(t);
      o.stop(t + len + 0.3);
    }
  }

  function pad(t, root, triad, len, vel = 1) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06 * vel, t + len * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.4);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1200;
    lp.connect(g);
    g.connect(bus);
    g.connect(verbSend);
    for (const iv of [...triad.map((x) => x + 24), 12]) {
      for (const det of [-12, 12]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(root + iv);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + len + 0.5);
      }
    }
  }

  function riser(t, len) {
    const n = noiseSrc(t, len + 0.1);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(7000, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + len);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.08);
    n.connect(bp).connect(g).connect(bus);
  }

  // The crowd at the line: band-passed noise that swells and fades.
  function roar(t) {
    for (const f of [700, 1400, 2600]) {
      const n = noiseSrc(t, 2);
      const n2 = noiseSrc(t + 1.9, 2);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
      n.connect(bp);
      n2.connect(bp);
      bp.connect(g);
      g.connect(bus);
      g.connect(verbSend);
    }
  }

  // ------------------------------------------------------------ sequencer

  function playStep(t, s) {
    const beat16 = s % 16;
    const barInLoop = bar % 4;

    if (mode === "intro") {
      // Heartbeat: lub-dub on one, and a pad that breathes every two bars.
      if (beat16 === 0) kick(t, 0.75);
      if (beat16 === 3) kick(t, 0.45);
      if (beat16 === 0 && bar % 2 === 0) pad(t, 36, [0, 3, 7], S16 * 32, 1);
      if (lastPhase === "set" && beat16 % 2 === 0) hat(t, false, 0.5 + beat16 / 32);
      return;
    }

    // Riff: the first four bars of every sixteen in the drive.
    if (mode === "drive" && bar % 16 < 4) {
      const riffBar = bar % 4;
      for (const [at, midi, len] of RIFF[riffBar]) {
        if (at !== beat16) continue;
        const big = len >= 3;
        stab(t, midi, S16 * len * (big ? 1.1 : 0.8), big ? 1.15 : 0.95);
        bass(t, midi, S16 * len * 0.9);
        kick(t, big ? 1 : 0.8);
        if (big) {
          crash(t, riffBar === 3 ? 1.2 : 0.75);
          for (const iv of [24, 31, 36]) brass(t, midi + iv, S16 * len * 0.9, 0.8);
        }
      }
      // A snare roll that climbs back into the groove.
      if (riffBar === 3 && beat16 >= 8) snare(t, 0.3 + ((beat16 - 8) / 7) * 0.8);
      if (riffBar === 3 && beat16 >= 12) tom(t, [45, 43, 40, 38][beat16 - 12]);
      return;
    }

    const prog = mode === "victory" ? VICTORY : DRIVE;
    const chord = prog[barInLoop];
    const fill = mode !== "victory" && bar % 8 === 7 && bar % 16 !== 15;

    // Drums.
    if (beat16 === 0 || beat16 === 8 || (beat16 === 10 && barInLoop % 2 === 1)) kick(t);
    if (fill && beat16 >= 12) tom(t, [50, 47, 43, 40][beat16 - 12]);
    else if (beat16 === 4 || beat16 === 12) snare(t);
    if (beat16 % 2 === 0 && !(fill && beat16 >= 12)) hat(t, beat16 === 14, beat16 % 4 === 0 ? 1 : 0.7);
    if (beat16 === 0 && bar % 4 === 0) crash(t, bar % 16 === 4 ? 1.2 : 0.7);

    // Bass: pumping eighths, octave jump on the last one.
    if (beat16 % 2 === 0) bass(t, chord.root + (beat16 === 14 ? 12 : 0), S16 * 1.6);

    // Guitar stabs.
    for (const [at, len] of STABS) if (at === beat16) stab(t, chord.root, S16 * len * (len > 1 ? 1.2 : 0.7), len > 1 ? 1 : 0.75);

    // Lead.
    if (mode === "victory" || lead) {
      const line = (mode === "victory" ? VICTORY_LEAD : LEAD)[barInLoop];
      for (const [at, midi, len] of line) if (at === beat16) brass(t, midi, S16 * len);
    }
    if (mode === "victory" && beat16 === 0) pad(t, chord.root, chord.triad, S16 * 16, 1.2);
  }

  function schedule() {
    if (!ctx) return;
    if (nextTime < ctx.currentTime - 0.25) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + LOOKAHEAD) {
      // Mode changes wait for the next beat (or bar, out of the intro).
      if (pending && step % (pending === "drive" && mode === "intro" ? 4 : 16) === 0) {
        if (pending !== "intro" && mode === "intro") crash(nextTime, 1);
        mode = pending;
        pending = null;
        step = 0;
        bar = 0;
      }
      playStep(nextTime, step);
      nextTime += S16;
      step++;
      if (step % 16 === 0) bar++;
    }
  }

  function setMode(m) {
    if (m === mode && !pending) return;
    if (m === pending) return;
    pending = m === mode ? null : m;
  }

  // ------------------------------------------------------------ public

  return {
    get enabled() {
      return enabled;
    },

    // Call from a click or key press.
    enable() {
      if (!ctx) init();
      ctx.resume();
      enabled = true;
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0.55, ctx.currentTime, 0.4);
      if (!timer) {
        nextTime = ctx.currentTime + 0.08;
        timer = setInterval(schedule, 25);
      }
    },

    disable() {
      enabled = false;
      if (!ctx) return;
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      clearInterval(timer);
      timer = null;
      setTimeout(() => !enabled && ctx.suspend(), 600);
    },

    // Called every frame with the race state; cheap when nothing changes.
    update({ phase, stop, finalTime, speed }) {
      const finished = finalTime != null;
      if (ctx && enabled) {
        const now = ctx.currentTime;
        // The intro is heard through a closed filter that opens on "Set".
        const cutoff = phase === "hero" ? 900 : phase === "marks" ? 1500 : phase === "set" ? 4000 : 18000;
        bus.frequency.setTargetAtTime(cutoff, now, 0.3);
        if (phase === "set" && lastPhase !== "set") riser(now, S16 * 14);
        if (stop > lastStop && stop >= 0 && !finished) crash(now + 0.01, 0.9);
        if (finished && !wasFinished) {
          kick(now);
          crash(now, 1.2);
          for (const m of [60, 64, 67, 72]) brass(now, m, 1.6, 1.3);
          stab(now, 36, 1.2, 1.2);
          roar(now);
        }
        // A sprint pushes the reverb wetter, like the stadium opening up.
        verbSend.gain.setTargetAtTime(0.28 + Math.min(0.2, speed / 60), now, 0.5);
      }
      lead = stop >= 2;
      if (finished) setMode("victory");
      else if (phase === "hero" || phase === "marks" || phase === "set") setMode("intro");
      else setMode("drive");
      lastStop = stop;
      wasFinished = finished;
      lastPhase = phase;
    },

    dispose() {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      ctx?.close();
    },
  };
}
