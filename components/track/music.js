// The soundtrack: an original dark trap beat, synthesised live with Web Audio.
// No audio files. It follows the race:
//
//   intro    an eerie bell line and a low pad, heard through a closed filter
//   set      a noise riser and a hi-hat roll on "Set"
//   drive    the drop on "Go": distorted 808 with slides, a clap on three,
//            hi-hats with rolls and triplets, the bells on top. A 16-bar
//            form with a two-bar breakdown at the end that rolls back in
//   choir    drive plus a dark choir pad, from the second split on
//   victory  the same beat turned major after the finish line
//
// Gates get a crash; the finish gets a big 808, a bell chord and the crowd.
//
// Browsers only start audio after a click or key press, so `enable()` must be
// called from one. Everything is scheduled a little ahead on the audio clock,
// so timing holds even when the main thread is busy rendering.

// Trap tempo, felt in half time: the clap lands once a bar.
const BPM = 140;
const S16 = 60 / BPM / 4;
const LOOKAHEAD = 0.14;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// F minor, with a C major turnaround (harmonic minor) for the eerie pull back
// to Fm. `bass` is the 808's note; `tones` voice the pads and choir.
const DRIVE = [
  { bass: 41, tones: [65, 68, 72] }, // Fm
  { bass: 37, tones: [61, 65, 68] }, // Db
  { bass: 34, tones: [58, 61, 65] }, // Bbm
  { bass: 36, tones: [60, 64, 67] }, // C
];
// After the line: Db, Eb, then F major.
const VICTORY = [
  { bass: 37, tones: [61, 65, 68] },
  { bass: 39, tones: [63, 67, 70] },
  { bass: 41, tones: [65, 69, 72] },
  { bass: 41, tones: [65, 69, 72] },
];

// Bell line, one bar per chord: [step, midi, length in 16ths]. Original.
const BELL = [
  [
    [0, 84, 3],
    [3, 80, 3],
    [6, 77, 2],
    [8, 79, 2],
    [10, 80, 3],
    [14, 84, 2],
  ],
  [
    [0, 85, 3],
    [3, 80, 3],
    [6, 77, 2],
    [8, 80, 2],
    [10, 84, 4],
    [14, 80, 2],
  ],
  [
    [0, 82, 3],
    [3, 77, 3],
    [6, 73, 2],
    [8, 77, 2],
    [10, 80, 3],
    [14, 82, 2],
  ],
  [
    [0, 79, 3],
    [3, 76, 3],
    [6, 72, 2],
    [8, 76, 2],
    [10, 79, 2],
    [12, 82, 2],
    [14, 84, 2],
  ],
];
const VICTORY_BELL = [
  [
    [0, 85, 3],
    [3, 80, 3],
    [6, 77, 2],
    [8, 80, 2],
    [10, 85, 4],
    [14, 89, 2],
  ],
  [
    [0, 87, 3],
    [3, 82, 3],
    [6, 79, 2],
    [8, 82, 2],
    [10, 87, 4],
    [14, 91, 2],
  ],
  [
    [0, 89, 3],
    [3, 84, 3],
    [6, 81, 2],
    [8, 84, 2],
    [10, 89, 6],
  ],
  [
    [0, 93, 8],
    [8, 89, 8],
  ],
];

// 808 bounce, one bar per chord: [step, semitones over the bass note,
// length in 16ths, slide in from the last note].
const BOUNCE = [
  [
    [0, 0, 6],
    [7, 0, 2],
    [10, 0, 3],
    [13, 12, 3, true],
  ],
  [
    [0, 0, 6],
    [7, 0, 2],
    [10, 0, 6],
  ],
  [
    [0, 0, 6],
    [7, 0, 2],
    [10, 0, 3],
    [13, 7, 3, true],
  ],
  [
    [0, 0, 4],
    [4, 0, 2],
    [7, 0, 3],
    [10, 12, 2, true],
    [12, 0, 4, true],
  ],
];

export function createSoundtrack() {
  let ctx = null;
  let out, bus, verb, verbSend, echoSend, noise, drive808;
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
  let choir = false;
  // The 808 is one voice: each note cuts the last, and slides from its pitch.
  let last808 = null;

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    out = ctx.createGain();
    out.gain.value = 0;
    out.connect(comp).connect(ctx.destination);

    // Master low-pass: closed and murky in the intro, wide open at the drop.
    bus = ctx.createBiquadFilter();
    bus.type = "lowpass";
    bus.frequency.value = 900;
    bus.Q.value = 0.7;
    bus.connect(out);

    // A dark hall: generated impulse, stereo, darker towards the tail.
    verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.6 - k * 0.5);
        d[i] = lp * Math.pow(1 - k, 2.6);
      }
    }
    verb.buffer = ir;
    verbSend = ctx.createGain();
    verbSend.gain.value = 0.3;
    verbSend.connect(verb).connect(bus);

    // Ping-pong echo on the bells, dotted eighths.
    echoSend = ctx.createGain();
    echoSend.gain.value = 0.28;
    const dl = ctx.createDelay(1);
    const dr = ctx.createDelay(1);
    dl.delayTime.value = dr.delayTime.value = S16 * 3;
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = fbR.gain.value = 0.36;
    const panL = ctx.createStereoPanner();
    const panR = ctx.createStereoPanner();
    panL.pan.value = -0.7;
    panR.pan.value = 0.7;
    const echoTone = ctx.createBiquadFilter();
    echoTone.type = "lowpass";
    echoTone.frequency.value = 3200;
    echoSend.connect(dl);
    dl.connect(fbL).connect(dr);
    dr.connect(fbR).connect(dl);
    dl.connect(panL).connect(echoTone);
    dr.connect(panR).connect(echoTone);
    echoTone.connect(bus);
    echoTone.connect(verbSend);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // The 808 runs hot through saturation, so its harmonics carry on laptop
    // and phone speakers that can't play the fundamental.
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.8);
    }
    const sh = ctx.createWaveShaper();
    sh.curve = curve;
    sh.oversample = "2x";
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.value = 0.42;
    sh.connect(tone).connect(g).connect(bus);
    drive808 = sh;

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

  // Short, punchy kick on top of the 808 so the downbeats hit.
  function kick(t, vel = 1) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.06);
    env(g, t, 0.75 * vel, 0.002, 0.01, 0.16);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.22);
  }

  function sub808(t, midi, len, slide = false, vel = 1) {
    const f = mtof(midi);
    if (last808) {
      // Cut the last note right as this one starts.
      last808.g.gain.cancelScheduledValues(t);
      last808.g.gain.setTargetAtTime(0.0001, t, 0.012);
      last808.o.stop(t + 0.08);
    }
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    if (slide && last808) {
      o.frequency.setValueAtTime(mtof(last808.midi), t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
    } else {
      // The 808's knock: a quick drop into the note.
      o.frequency.setValueAtTime(f * 2.2, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.setTargetAtTime(vel * 0.7, t + 0.05, len * 0.6);
    g.gain.setTargetAtTime(0.0001, t + len, 0.06);
    o.connect(g).connect(drive808);
    o.start(t);
    o.stop(t + len + 0.4);
    last808 = { o, g, midi };
  }

  // Clap: three quick bursts, then a short tail into the hall.
  function clap(t, vel = 1) {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1250;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const dt of [0, 0.011, 0.023]) {
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.5 * vel, t + dt + 0.002);
      g.gain.exponentialRampToValueAtTime(0.06 * vel, t + dt + 0.01);
    }
    g.gain.setValueAtTime(0.4 * vel, t + 0.034);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    noiseSrc(t, 0.3).connect(bp).connect(g);
    g.connect(bus);
    const wet = ctx.createGain();
    wet.gain.value = 1.6;
    g.connect(wet).connect(verbSend);
  }

  function hat(t, vel = 1, open = false) {
    const n = noiseSrc(t, open ? 0.3 : 0.05);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7500;
    const pk = ctx.createBiquadFilter();
    pk.type = "peaking";
    pk.frequency.value = 10500;
    pk.gain.value = 6;
    const g = ctx.createGain();
    env(g, t, (open ? 0.09 : 0.075) * vel, 0.001, 0.003, open ? 0.24 : 0.03);
    n.connect(hp).connect(pk).connect(g).connect(bus);
  }

  // A dry wooden click for the off-beats.
  function rim(t, vel = 1) {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(1650, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.02);
    const g = ctx.createGain();
    env(g, t, 0.12 * vel, 0.001, 0.003, 0.04);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.07);
  }

  function crash(t, vel = 1) {
    const n = noiseSrc(t, 2.2);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 5000;
    const g = ctx.createGain();
    env(g, t, 0.16 * vel, 0.002, 0.04, 1.7);
    n.connect(hp).connect(g);
    g.connect(bus);
    g.connect(verbSend);
  }

  // Bell: FM with an inharmonic modulator, so it rings glassy and a little
  // wrong. The brightness dies faster than the note, like a struck bar.
  function bell(t, midi, len, vel = 1) {
    const f = mtof(midi);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    mod.frequency.value = f * 3.5;
    modGain.gain.setValueAtTime(f * 2.4, t);
    modGain.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.5);
    mod.connect(modGain).connect(car.frequency);
    car.frequency.value = f;
    const g = ctx.createGain();
    const ring = Math.max(0.5, len * 1.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.11 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    car.connect(g);
    g.connect(bus);
    g.connect(verbSend);
    g.connect(echoSend);
    for (const o of [car, mod]) {
      o.start(t);
      o.stop(t + ring + 0.05);
    }
  }

  // Low, dark pad under the intro.
  function pad(t, tones, len, vel = 1) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05 * vel, t + len * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.4);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 700;
    lp.connect(g);
    g.connect(bus);
    g.connect(verbSend);
    for (const m of tones) {
      for (const det of [-10, 10]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(m - 12);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + len + 0.5);
      }
    }
  }

  // Choir: saws through two vowel formants ("ah"), slow in, slow out.
  function voices(t, tones, len, vel = 1) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07 * vel, t + len * 0.35);
    g.gain.setValueAtTime(0.07 * vel, t + len * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.3);
    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.value = 720;
    f1.Q.value = 5;
    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.value = 1150;
    f2.Q.value = 6;
    f1.connect(g);
    f2.connect(g);
    g.connect(bus);
    const wet = ctx.createGain();
    wet.gain.value = 1.8;
    g.connect(wet).connect(verbSend);
    for (const m of tones) {
      for (const det of [-14, 0, 14]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(m);
        o.detune.value = det;
        o.connect(f1);
        o.connect(f2);
        o.start(t);
        o.stop(t + len + 0.4);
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
    g.gain.exponentialRampToValueAtTime(0.16, t + len);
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

  // Hi-hats: eighths with a skip, 32nd rolls every other bar, and a triplet
  // run every fourth. `t` is this 16th's time.
  function hats(t, beat16, barNo) {
    if (barNo % 2 === 1 && beat16 >= 12) {
      for (let k = 0; k < 2; k++) hat(t + (k * S16) / 2, 0.45 + ((beat16 - 12) * 2 + k) * 0.08);
      return;
    }
    if (barNo % 4 === 3 && beat16 >= 4 && beat16 < 8) {
      if (beat16 % 2 === 0) for (let k = 0; k < 3; k++) hat(t + (k * S16 * 2) / 3, 0.7);
      return;
    }
    if (beat16 % 2 === 0) hat(t, beat16 % 4 === 0 ? 1 : 0.65);
    else if (beat16 === 7 || beat16 === 15) hat(t, 0.4);
  }

  function playStep(t, s) {
    const beat16 = s % 16;
    const barInLoop = bar % 4;
    const victory = mode === "victory";
    const prog = victory ? VICTORY : DRIVE;
    const chord = prog[barInLoop];
    const bells = victory ? VICTORY_BELL : BELL;
    for (const [at, midi, len] of bells[barInLoop]) if (at === beat16) bell(t, midi, S16 * len, mode === "intro" ? 1.8 : 1);

    if (mode === "intro") {
      if (beat16 === 0 && bar % 2 === 0) pad(t, DRIVE[barInLoop].tones, S16 * 32, 1.6);
      // "Set": the hats come in and tighten into a roll.
      if (lastPhase === "set") {
        if (beat16 < 8) {
          if (beat16 % 2 === 0) hat(t, 0.5);
        } else for (let k = 0; k < 2; k++) hat(t + (k * S16) / 2, 0.45 + (beat16 - 8) * 0.06);
      }
      return;
    }

    // The last two bars of sixteen break down, then roll back into the drop.
    const pos = bar % 16;
    if (!victory && pos === 14) {
      if (beat16 === 0) sub808(t, chord.bass, S16 * 16, false, 0.8);
      if (beat16 % 4 === 0) hat(t, 0.5);
      return;
    }
    if (!victory && pos === 15) {
      if (beat16 === 0) sub808(t, chord.bass, S16 * 8, false, 0.7);
      hat(t, 0.35 + beat16 * 0.03);
      if (beat16 >= 8) hat(t + S16 / 2, 0.35 + beat16 * 0.03);
      if (beat16 >= 12) clap(t, 0.35 + (beat16 - 12) * 0.18);
      if (beat16 === 8) riser(t, S16 * 8);
      return;
    }

    // Drums.
    for (const [at, semis, len, slide] of BOUNCE[barInLoop]) {
      if (at !== beat16) continue;
      sub808(t, chord.bass + semis, S16 * len, slide);
      if (!slide && (at === 0 || at === 10)) kick(t, at === 0 ? 1 : 0.8);
    }
    if (beat16 === 8) clap(t);
    hats(t, beat16, bar);
    if ((beat16 === 3 || beat16 === 11) && barInLoop % 2 === 0) rim(t, 0.8);
    if (beat16 === 6 && barInLoop === 1) hat(t, 0.6, true);
    if (beat16 === 0 && pos === 0) crash(t, 0.9);

    // The choir comes in from the second split, and for the victory lap.
    if ((choir || victory) && beat16 === 0) voices(t, chord.tones, S16 * 16, victory ? 1.2 : 1);
  }

  function schedule() {
    if (!ctx) return;
    if (nextTime < ctx.currentTime - 0.25) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + LOOKAHEAD) {
      // Mode changes wait for the next beat (or bar, out of the intro).
      if (pending && step % (pending === "drive" && mode === "intro" ? 4 : 16) === 0) {
        if (pending !== "intro" && mode === "intro") {
          // The drop.
          crash(nextTime, 0.9);
          kick(nextTime, 0.85);
        }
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
          kick(now, 1.2);
          sub808(now, 29, 1.8, false, 1.1);
          crash(now, 1.2);
          for (const m of [77, 81, 84, 89]) bell(now, m, 1.4, 1.1);
          roar(now);
        }
        // A sprint pushes the reverb wetter, like the stadium opening up.
        verbSend.gain.setTargetAtTime(0.26 + Math.min(0.2, speed / 60), now, 0.5);
      }
      choir = stop >= 2;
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
