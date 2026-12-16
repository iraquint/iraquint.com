import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { frame, paint, place, laneCenter, LANES, LANE_W, R0, TRACK_IN, TRACK_OUT, T_START, T_CORNERS, yawAlong } from "./oval";
import { COLORS, fonts, trackTexture, grassTexture, concreteTexture, paintTexture, gateTexture, ribbonTexture, floodTexture, glowTexture, Jumbotron, Clock } from "./textures";
import { band, makeSky, makeSkyline, makeCrowd, makeFloodlight, makeRunner, Particles } from "./build";
import { STOPS, HERO_END, FINISH_AT, RACE, distanceAt, stopAt, gateAt, formatTime, finishNote } from "./content";

// The whole stadium, and the run around it. The page owns the scroll bar;
// it calls setTarget(p) with scroll progress 0..1 and gets onFrame(state)
// back every frame for the HUD.

const RUN_LANE = laneCenter(4);
const GATE_D = (TRACK_IN + TRACK_OUT) / 2;
const GATE_HALF = (TRACK_OUT - TRACK_IN) / 2 + 0.35;
const tAt = (r) => T_START + r / RACE;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export function createStadium(canvas, { onFrame, reducedMotion = false } = {}) {
  const mobile = matchMedia("(max-width: 760px), (pointer: coarse)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: "high-performance" });
  // Resolution steps, sharpest first. The frame loop drops a step whenever
  // the device can't hold ~45fps, so slow phones trade sharpness for speed.
  const dpr = window.devicePixelRatio || 1;
  const quality = (mobile ? [1.25, 1, 0.8, 0.65] : [1.75, 1.4, 1.1, 0.9]).map((q) => Math.min(dpr, q));
  let qLevel = 0;
  renderer.setPixelRatio(quality[0]);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x2a1534, 0.0038);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.25, 2000);
  scene.add(camera);

  const { display, mono } = fonts();

  // ---------------------------------------------------------------- light
  scene.add(new THREE.HemisphereLight(0x9fb0ff, 0x3a2010, 1.1));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
  key.position.set(70, 120, 50);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff8a5c, 0.9);
  rim.position.set(-80, 40, -90);
  scene.add(rim);

  // The city floor, so the stadium sits on something beyond its walls.
  const city = new THREE.Mesh(new THREE.CircleGeometry(1400, 64), new THREE.MeshStandardMaterial({ color: 0x14121b, roughness: 1 }));
  city.rotation.x = -Math.PI / 2;
  city.position.y = -0.4;
  scene.add(city);

  const sky = makeSky();
  scene.add(sky);
  scene.add(makeSkyline(mobile ? 140 : 260));

  // ---------------------------------------------------------------- ground
  const grass = grassTexture();
  scene.add(
    new THREE.Mesh(
      band({ d0: -R0 + 0.01, d1: TRACK_IN - 0.12, world: true, uScale: 24, segments: 240 }),
      new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }),
    ),
  );

  const rubber = trackTexture();
  rubber.repeat.set(1, 2);
  scene.add(
    new THREE.Mesh(
      band({ d0: TRACK_IN, d1: TRACK_OUT, uScale: 5 }),
      new THREE.MeshStandardMaterial({ map: rubber, roughness: 0.88, metalness: 0 }),
    ),
  );

  // Lane lines and the inside kerb, merged into one white mesh.
  const lines = [];
  for (let k = 0; k <= LANES; k++) lines.push(band({ d0: k * LANE_W - 0.03, d1: k * LANE_W + 0.03, y0: 0.006 }));
  lines.push(band({ d0: TRACK_IN - 0.12, d1: TRACK_IN, y0: 0.05 }));
  scene.add(new THREE.Mesh(mergeGeometries(lines), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 })));

  // Apron between the track and the stands.
  const apron = concreteTexture("#4a2a2a");
  scene.add(
    new THREE.Mesh(band({ d0: TRACK_OUT, d1: 16.8, uScale: 6 }), new THREE.MeshStandardMaterial({ map: apron, roughness: 0.95 })),
  );

  // ---------------------------------------------------------------- stands
  const rows = mobile ? 9 : 16;
  const rowDepth = 1.15;
  const firstRow = 16.8;
  const stepY = (i) => 1.25 + i * 0.58;
  const steps = [];
  for (let i = 0; i < rows; i++) {
    const d = firstRow + i * rowDepth;
    steps.push(band({ d0: d, d1: d, y0: i ? stepY(i - 1) : 0, y1: stepY(i), segments: 240 }));
    steps.push(band({ d0: d, d1: d + rowDepth, y0: stepY(i), segments: 240 }));
  }
  const back = firstRow + rows * rowDepth;
  steps.push(band({ d0: back, d1: back, y0: stepY(rows - 1), y1: stepY(rows - 1) + 3.5, segments: 240 }));
  const concrete = concreteTexture("#2b2d3a");
  scene.add(new THREE.Mesh(mergeGeometries(steps), new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.9 })));

  // Roof canopy over the back rows, lit from beneath by a strip of LEDs.
  const roofY = stepY(rows - 1) + 6;
  scene.add(
    new THREE.Mesh(
      band({ d0: back - rows * rowDepth * 0.55, d1: back + 0.5, y0: roofY, segments: 240 }),
      new THREE.MeshStandardMaterial({ color: 0x15161d, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }),
    ),
  );
  scene.add(
    new THREE.Mesh(
      band({ d0: back - rows * rowDepth * 0.55, d1: back - rows * rowDepth * 0.55, y0: roofY - 0.35, y1: roofY, segments: 240 }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.lime).multiplyScalar(2.2), toneMapped: false }),
    ),
  );

  // The scrolling LED ribbon along the front of the stands.
  const ribbon = ribbonTexture(display);
  scene.add(
    new THREE.Mesh(
      band({ d0: firstRow - 0.05, d1: firstRow - 0.05, y0: 0.15, y1: 1.1, uScale: 30.4, flipU: true }),
      new THREE.MeshBasicMaterial({ map: ribbon, color: new THREE.Color(1.5, 1.5, 1.5), toneMapped: false }),
    ),
  );

  const crowd = makeCrowd({ rows, rowDepth, firstRow, stepY, spacing: mobile ? 1.05 : 0.62 });
  scene.add(crowd);

  // ---------------------------------------------------------------- floodlights
  const panel = floodTexture();
  const glow = glowTexture();
  for (const t of T_CORNERS) {
    const f = frame(t, back + 12);
    scene.add(makeFloodlight({ panelTex: panel, glowTex: glow, at: new THREE.Vector3(f.x, 0, f.z) }));
  }

  // ---------------------------------------------------------------- paint
  // Start/finish line, a checkered band after it, and lane numbers.
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf5f2ea });
  scene.add(paint(new THREE.Mesh(new THREE.PlaneGeometry(TRACK_OUT - TRACK_IN, 0.1), lineMat), tAt(0), GATE_D, 0.014));
  {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 16;
    const g = c.getContext("2d");
    for (let x = 0; x < 32; x++)
      for (let y = 0; y < 2; y++) {
        g.fillStyle = (x + y) % 2 ? "#f5f2ea" : "#0a0b10";
        g.fillRect(x * 8, y * 8, 8, 8);
      }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    const checker = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_OUT - TRACK_IN, 0.6), new THREE.MeshBasicMaterial({ map: t }));
    scene.add(paint(checker, tAt(-0.6), GATE_D, 0.013));
  }
  for (let k = 1; k <= LANES; k++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: paintTexture(String(k), { font: display }), transparent: true, depthWrite: false }),
    );
    scene.add(paint(m, tAt(2.5), laneCenter(k)));
  }
  // The name in the infield, readable from the home straight and the air.
  {
    const name = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70 / 6),
      new THREE.MeshBasicMaterial({
        map: paintTexture("IRA QUINT", { w: 2048, h: 342, size: 300, font: display }),
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
      }),
    );
    name.rotation.x = -Math.PI / 2;
    name.position.set(0, 0.02, 15);
    scene.add(name);
  }

  // ---------------------------------------------------------------- blocks
  const blockParts = [];
  for (let k = 1; k <= LANES; k++) {
    const f = frame(tAt(-0.9), laneCenter(k));
    const yaw = yawAlong(f);
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.16, 0.2, 0.28);
      g.rotateX(-0.6);
      g.translate(side * 0.14, 0.1, side * 0.12);
      g.rotateY(yaw);
      g.translate(f.x, 0, f.z);
      blockParts.push(g);
    }
    const rail = new THREE.BoxGeometry(0.06, 0.04, 0.8);
    rail.translate(0, 0.02, 0);
    rail.rotateY(yaw);
    rail.translate(f.x, 0, f.z);
    blockParts.push(rail);
  }
  const blocks = new THREE.Mesh(mergeGeometries(blockParts), new THREE.MeshStandardMaterial({ color: 0x9aa0ad, metalness: 0.6, roughness: 0.35 }));
  scene.add(blocks);

  // Thin neon, kept at least 4px wide. Bloom works at half resolution, so a
  // tube a couple of pixels wide is about one pixel there: one frame bloom
  // picks it up and the next it skips it, and the whole glow (washing over
  // the gate's banner) blinks on and off as you run. Each frame a tube that
  // would draw thinner is widened, and dimmed by the same factor so it glows
  // the same. Up close they're wider than this anyway and nothing changes.
  const MIN_PX = 4;
  const thin = [];
  const keepVisible = (mat, anchor, meshes) => thin.push({ mat, base: mat.color.clone(), anchor, meshes, k: 1 });
  const anchorAt = new THREE.Vector3();
  function steadyThin() {
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, size.y);
    for (const set of thin) {
      set.anchor.getWorldPosition(anchorAt);
      const d = anchorAt.distanceTo(camera.position);
      let k = 1;
      for (const { t } of set.meshes) k = Math.max(k, (MIN_PX * d * perPx) / t);
      k = Math.min(k, 16);
      if (Math.abs(k - set.k) < 0.01) continue;
      set.k = k;
      for (const { mesh, axes } of set.meshes) for (const a of axes) mesh.scale[a] = k;
      set.mat.color.copy(set.base).multiplyScalar(1 / k);
    }
  }

  // Gate neon as soft glow, not solid boxes. A box's edge is hard: as you run,
  // a pixel along it is fully lit one frame and dark the next, and bloom
  // turns that into flicker. Two crossed strips with a bright core that fades
  // to nothing blend smoothly between pixels instead, so it holds steady.
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 1;
    const g = c.getContext("2d");
    const img = g.createImageData(64, 1);
    for (let x = 0; x < 64; x++) {
      const u = (x + 0.5) / 64 - 0.5;
      const v = Math.round(255 * Math.exp(-(u * u) / (2 * 0.14 * 0.14)));
      img.data.set([v, v, v, 255], x * 4);
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.ClampToEdgeWrapping;
    return t;
  })();
  // `core` is the tube's visible width; the strip is three times that, for
  // the fade. Vertical, or along x when `horizontal`.
  function softTube(len, core, mat, horizontal = false) {
    const tube = new THREE.Group();
    for (const turn of [0, 1]) {
      const geo = new THREE.PlaneGeometry(core * 3, len);
      if (horizontal) geo.rotateZ(Math.PI / 2);
      if (turn) horizontal ? geo.rotateX(Math.PI / 2) : geo.rotateY(Math.PI / 2);
      tube.add(new THREE.Mesh(geo, mat));
    }
    return tube;
  }

  // ---------------------------------------------------------------- gates
  const metal = new THREE.MeshStandardMaterial({ color: 0x1a1c24, metalness: 0.7, roughness: 0.35 });
  const gates = STOPS.map((stop, i) => {
    const finish = stop.id === "finish";
    const accent = finish ? COLORS.pink : i % 2 ? COLORS.cyan : COLORS.lime;
    const g = new THREE.Group();
    place(g, tAt(stop.at), GATE_D);
    const postGeo = new THREE.BoxGeometry(0.4, 6.4, 0.4);
    const neon = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: new THREE.Color(accent).multiplyScalar(3),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const tubes = [];
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, metal);
      post.position.set(s * GATE_HALF, 3.2, 0);
      g.add(post);
      // Phones go without the neon: their screens are small enough that it
      // reads as clutter, and it saves the draw calls.
      if (!mobile) {
        const strip = softTube(5.8, 0.07, neon);
        strip.position.set(s * GATE_HALF, 3.0, 0.23);
        g.add(strip);
        tubes.push({ mesh: strip, axes: ["x", "z"], t: 0.07 });
      }
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(GATE_HALF * 2 + 0.4, 0.45, 0.45), metal);
    bar.position.y = 6.2;
    g.add(bar);
    const bw = GATE_HALF * 2 - 0.9;
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(bw, (bw * 440) / 2048),
      new THREE.MeshBasicMaterial({ map: gateTexture(stop.gate, display, accent), color: new THREE.Color(0.82, 0.82, 0.82), toneMapped: false }),
    );
    banner.position.set(0, 4.75, 0.24);
    g.add(banner);
    // The banner's back, plain, so passing under doesn't reveal a hole.
    const backPlate = new THREE.Mesh(new THREE.PlaneGeometry(bw, (bw * 440) / 2048), metal);
    backPlate.rotation.y = Math.PI;
    backPlate.position.set(0, 4.75, 0.2);
    g.add(backPlate);
    if (!mobile) {
      const lightBar = softTube(GATE_HALF * 2 - 0.6, 0.06, neon, true);
      lightBar.position.set(0, 5.95, 0.25);
      g.add(lightBar);
      tubes.push({ mesh: lightBar, axes: ["y", "z"], t: 0.06 });
    }
    if (tubes.length) keepVisible(neon, g, tubes);
    scene.add(g);
    return { group: g, stop, accent };
  });

  // Finish extras: race clock on top, and the tape.
  const finishGate = gates[gates.length - 1].group;
  const clock = new Clock(mono);
  {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.3, 0.4), metal);
    housing.position.set(0, 7.2, 0);
    finishGate.add(housing);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.03), new THREE.MeshBasicMaterial({ map: clock.texture, color: new THREE.Color(1.6, 1.6, 1.6), toneMapped: false }));
    // Well clear of the housing's face (0.2), or the two flicker as they
    // fight over which is in front.
    face.position.set(0, 7.2, 0.25);
    finishGate.add(face);
  }
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0xf5f2ea, emissive: 0x554444, side: THREE.DoubleSide });
  const tape = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * (GATE_HALF - 0.2), 1.25, 0);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(GATE_HALF - 0.2, 0.06, 0.01), tapeMat);
    strip.position.x = (-s * (GATE_HALF - 0.2)) / 2;
    pivot.add(strip);
    finishGate.add(pivot);
    return { pivot, s };
  });

  // ---------------------------------------------------------------- jumbotron
  const jumbo = new Jumbotron({ display, mono }, "/assets/me-720.jpg");
  const screen = new THREE.Group();
  screen.position.set(0, 0, -14);
  {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 14, 12), metal);
    pole.position.y = 7;
    screen.add(pole);
    const head = new THREE.Group();
    head.position.y = 17;
    head.add(new THREE.Mesh(new THREE.BoxGeometry(30, 17.6, 1.2), metal));
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(28.4, 16),
      new THREE.MeshBasicMaterial({ map: jumbo.texture, color: new THREE.Color(0.92, 0.92, 0.92), toneMapped: false }),
    );
    // Well clear of the box's face (0.6), or from the aerial view the box
    // shows through the screen in flickering patches.
    face.position.z = 0.68;
    head.add(face);
    const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.lime).multiplyScalar(2.6), toneMapped: false });
    const frameTubes = [];
    for (const [w, h, x, y] of [
      [30.2, 0.18, 0, 8.9],
      [30.2, 0.18, 0, -8.9],
      [0.18, 17.8, 15.1, 0],
      [0.18, 17.8, -15.1, 0],
    ]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), neon);
      e.position.set(x, y, 0.65);
      head.add(e);
      frameTubes.push({ mesh: e, axes: [w < h ? "x" : "y"], t: 0.18 });
    }
    keepVisible(neon, head, frameTubes);
    screen.add(head);
  }
  scene.add(screen);

  // ---------------------------------------------------------------- pacers
  const pacers = [
    { lane: 2, color: COLORS.cyan, lead: 9, rate: 1.1 },
    { lane: 6, color: COLORS.pink, lead: 15, rate: 0.75 },
  ].map((p) => {
    const body = makeRunner(p.color);
    scene.add(body);
    return { ...p, body, r: p.lead * 0.5, phase: Math.random() * 6, run: 0, turn: 0 };
  });

  // ---------------------------------------------------------------- particles + speed lines
  const sparks = new Particles(mobile ? 2500 : 4500);
  scene.add(sparks.points);

  const N_LINES = mobile ? 70 : 140;
  const linePos = new Float32Array(N_LINES * 6);
  const lineSeeds = [];
  for (let i = 0; i < N_LINES; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = 1.4 + Math.random() * 4.5;
    lineSeeds.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr * 0.7, z: -Math.random() * 70, len: 2 + Math.random() * 5 });
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage));
  const lineMat2 = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const speedLines = new THREE.LineSegments(lineGeo, lineMat2);
  speedLines.frustumCulled = false;
  camera.add(speedLines);

  // ---------------------------------------------------------------- post
  const size = new THREE.Vector2();
  // No MSAA on the target: multisampling together with the bloom pass left
  // whole regions of the frame empty. FXAA at the end smooths edges instead.
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.55, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(new FXAAPass());

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    renderer.getDrawingBufferSize(size);
    bloom.resolution.set(size.x / (mobile ? 4 : 2), size.y / (mobile ? 4 : 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    crowd.setPointScale(size.y);
    sparks.mat.uniforms.uScale.value = size.y * 0.6;
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // ---------------------------------------------------------------- state
  let target = 0;
  let p = 0;
  let r = 0;
  let speed = 0;
  let started = null;
  let finalTime = null;
  let tapeBroken = 0;
  let excite = 0.3;
  let screenKey = "";
  let lastStop = -1;
  let fireworkIn = 1.2;
  let clockAt = 0;
  let raf = 0;
  let last = performance.now();
  const t0 = last;
  const f = {};
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const heroPos = new THREE.Vector3();
  const heroLook = new THREE.Vector3(0, 2, 0);

  const FIREWORK_COLORS = [[COLORS.lime, "#ffffff"], [COLORS.pink, "#ffd23f"], [COLORS.cyan, "#ffffff"], ["#ff7a2e", "#ffd23f"], [COLORS.lime, COLORS.cyan]];
  const firework = () => {
    sparks.emit({
      n: mobile ? 110 : 180,
      at: new THREE.Vector3((Math.random() - 0.5) * 150, 50 + Math.random() * 35, (Math.random() - 0.5) * 90),
      speed: [10, 18],
      colors: FIREWORK_COLORS[(Math.random() * FIREWORK_COLORS.length) | 0],
      life: [1.4, 2.4],
      gravity: -5,
      drag: 1.3,
      size: [0.9, 1.6],
    });
  };

  function updateScreen(i, time) {
    let state;
    if (i < 0) state = { kind: "hero" };
    else if (STOPS[i].screen.kind === "finish") {
      state = { kind: "finish", time: finalTime != null ? formatTime(finalTime) : "--.--", note: finalTime != null ? finishNote(finalTime) : "" };
    } else state = STOPS[i].screen;
    const k = JSON.stringify(state);
    if (k !== screenKey) {
      screenKey = k;
      jumbo.draw(state);
    }
  }

  // Frame-time watch for the resolution steps above. Skips the first
  // seconds, when shaders compile and textures upload.
  const perf = { since: 0, frames: 0, spent: 0 };
  function watchPerf(now, raw) {
    if (now - t0 < 2500 || qLevel >= quality.length - 1 || document.hidden) return;
    if (!perf.since) perf.since = now;
    perf.frames++;
    perf.spent += raw;
    if (now - perf.since < 1500) return;
    const avg = perf.spent / perf.frames;
    perf.since = now;
    perf.frames = perf.spent = 0;
    if (avg > 22) {
      qLevel++;
      renderer.setPixelRatio(quality[qLevel]);
      resize();
    }
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    watchPerf(now, now - last);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = (now - t0) / 1000;

    // Scroll is smoothed, so a flick of the wheel becomes a burst of speed.
    const prevR = r;
    p = damp(p, target, 5, dt);
    if (Math.abs(p - target) < 1e-5) p = target;
    r = distanceAt(p);
    const inst = dt > 0 ? (r - prevR) / dt : 0;
    speed = damp(speed, Math.max(0, inst), 6, dt);

    // Race clock: starts out of the blocks, stops at the line. Back in the
    // blocks resets it, so the race can be run again.
    if (r <= 0.05) {
      started = null;
      finalTime = null;
    } else if (started == null) started = now;
    // Backing up off the finish reopens the race: the clock runs again.
    if (finalTime != null && r < RACE - 2) finalTime = null;
    if (started != null && finalTime == null && r >= RACE) {
      finalTime = (now - started) / 1000;
      sparks.emit({ n: mobile ? 300 : 600, at: tmp.set(finishGate.position.x, 6, finishGate.position.z), speed: [3, 11], up: 4, colors: [COLORS.lime, COLORS.pink, COLORS.cyan, "#ffd23f", "#ffffff"], life: [2.5, 4], gravity: -3, drag: 0.8, size: [0.18, 0.3] });
      for (let i = 0; i < 3; i++) setTimeout(firework, i * 220);
    }
    const elapsed = finalTime ?? (started != null ? (now - started) / 1000 : null);
    if (now - clockAt > 45 || finalTime != null) {
      clockAt = now;
      clock.draw(formatTime(elapsed));
    }

    // Gate passes: a burst of sparks off the crossbar as you go under it.
    const si = stopAt(r);
    const gi = gateAt(r);
    if (gi > lastStop && gi >= 0 && STOPS[gi].id !== "finish") {
      const g = gates[gi];
      sparks.emit({ n: mobile ? 80 : 140, at: tmp.set(g.group.position.x, 6.2, g.group.position.z), speed: [3, 8], up: 2, colors: [g.accent, "#ffffff"], life: [0.8, 1.4], gravity: -9, drag: 1.5, size: [0.12, 0.22] });
    }
    lastStop = gi;
    updateScreen(p < HERO_END * 0.5 ? -1 : si, time);

    // ---------------------------------------------------------- camera
    const heroK = smooth(0, 1, p / HERO_END);
    const endK = smooth(FINISH_AT, 1, p);
    const sf = Math.min(1, speed / 9);
    const t = tAt(r);
    frame(t, RUN_LANE, f);

    // Crouch in the blocks, rise to "set", then drive up to full height.
    const crouch = 0.55 + 0.3 * smooth(0.55, 0.9, heroK);
    let h = crouch + (1.62 - crouch) * smooth(0, 20, r);
    const stride = (r * Math.PI) / 2.1;
    if (!reducedMotion) h += Math.abs(Math.sin(stride)) * 0.06 * sf;
    camPos.set(f.x, h + endK * 2.4, f.z);
    frame(t + 14 / RACE, RUN_LANE - 0.4, f);
    look.set(f.x, h * 0.9 - 0.15 * (1 - smooth(0, 10, r)), f.z);
    // After the line: ease off and look up at the fireworks over the stands.
    frame(t + 40 / RACE, RUN_LANE + 30, f);
    look.lerp(tmp.set(f.x, 26, f.z), endK * 0.85);

    // Aerial orbit before the race, blended down into the blocks.
    const portrait = camera.aspect < 1;
    const orbit = time * 0.05 + 0.6;
    const reach = portrait ? 1.35 : 1;
    // Wide and high enough to clear the floodlight towers as it circles.
    heroPos.set(Math.cos(orbit) * 175 * reach, 72 * reach, Math.sin(orbit) * 140 * reach);
    camera.position.lerpVectors(heroPos, camPos, heroK);
    camera.position.y += Math.sin(heroK * Math.PI) * 12;
    tmp.lerpVectors(heroLook, look, heroK);
    camera.lookAt(tmp);
    if (!reducedMotion) {
      camera.rotateZ(Math.sin(stride) * 0.012 * sf);
      if (sf > 0.6) camera.rotateX((Math.random() - 0.5) * 0.002 * sf);
    }
    const baseFov = portrait ? 72 : 58;
    const fov = baseFov + (reducedMotion ? 0 : sf * 16) - endK * 4;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // ---------------------------------------------------------- world motion
    sky.update(time, camera);
    blocks.visible = r < 40;
    // The first gate stands just past the start line, which is also the
    // finish: it's gone once you're past halfway, so the home straight
    // shows only the finish gate ahead.
    gates[0].group.visible = r < RACE / 2;

    const brk = finalTime != null || r >= RACE ? 1 : 0;
    tapeBroken = damp(tapeBroken, brk, brk ? 5 : 20, dt);
    for (const { pivot, s } of tape) pivot.rotation.set(0, -s * tapeBroken * 1.5, s * tapeBroken * 0.8);

    let near = 0;
    for (const g of gates) near = Math.max(near, 1 - Math.abs(r - g.stop.at) / 14);
    const want = finalTime != null ? 1 : heroK < 1 ? 0.55 : 0.2 + Math.max(0, near) * 0.7 + sf * 0.2;
    excite = damp(excite, want, 2, dt);
    crowd.uniforms.uTime.value = time;
    crowd.uniforms.uExcite.value = excite;
    ribbon.offset.x = time * 0.035;

    // The jumbotron turns to face you.
    const yaw = Math.atan2(camera.position.x - screen.position.x, camera.position.z - screen.position.z);
    let dy = yaw - screen.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    screen.rotation.y += dy * (1 - Math.exp(-2.5 * dt));

    // Pacers chase a spot just ahead of you, so a burst of speed passes them
    // and they reel you back in when you ease off.
    // Going back, they keep their gap and jog back with you, turned to face
    // the way they're going, instead of sliding backwards through the camera.
    const backing = r < prevR - 1e-3;
    for (const pc of pacers) {
      const before = pc.r;
      if (backing && r > 0.05) {
        pc.r = r + Math.max(3, before - prevR);
      } else {
        const goal = r <= 0.05 ? 0 : Math.min(r + pc.lead, RACE + 16);
        pc.r = damp(pc.r, goal, pc.rate, dt);
      }
      const moved = pc.r - before;
      const v = Math.abs(moved) / Math.max(dt, 1e-4);
      pc.run = damp(pc.run, Math.min(1, v / 3), 6, dt);
      pc.phase += (Math.abs(moved) * Math.PI * 2) / 4.2;
      pc.turn = damp(pc.turn, moved < -1e-3 ? 1 : 0, 10, dt);
      frame(tAt(pc.r), laneCenter(pc.lane), f);
      pc.body.position.set(f.x, 0, f.z);
      pc.body.rotation.y = yawAlong(f) + pc.turn * Math.PI;
      pc.body.pose(pc.phase, pc.run);
    }

    // Fireworks: a few during the aerial intro, a barrage after the finish.
    fireworkIn -= dt;
    if (fireworkIn <= 0) {
      if (finalTime != null) {
        firework();
        fireworkIn = 0.35 + Math.random() * 0.45;
      } else if (p < HERO_END * 0.6) {
        firework();
        fireworkIn = 1.4 + Math.random() * 1.6;
      } else fireworkIn = 0.5;
    }
    sparks.update(dt);

    // Speed lines stream past the camera.
    const lineOpacity = reducedMotion ? 0 : Math.max(0, (speed - 5) / 16) * 0.5;
    lineMat2.opacity = Math.min(0.5, lineOpacity);
    speedLines.visible = lineMat2.opacity > 0.01;
    if (speedLines.visible) {
      for (let i = 0; i < N_LINES; i++) {
        const s = lineSeeds[i];
        s.z += speed * dt * 2.2;
        if (s.z > 2) s.z = -60 - Math.random() * 20;
        linePos.set([s.x, s.y, s.z, s.x, s.y, s.z - s.len * (0.5 + sf)], i * 6);
      }
      lineGeo.attributes.position.needsUpdate = true;
    }

    steadyThin();
    composer.render(dt);

    onFrame?.({ p, r, speed, elapsed, finalTime, t, stop: si, gate: gi, hero: heroK < 1 });
  }
  raf = requestAnimationFrame(tick);

  return {
    setTarget(v) {
      target = Math.min(1, Math.max(0, v));
    },
    // Jump straight to a progress without the run-up, e.g. on first load.
    snap(v) {
      target = p = Math.min(1, Math.max(0, v));
      r = distanceAt(p);
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
          m.dispose();
        }
      });
      composer.dispose?.();
      rt.dispose();
      renderer.dispose();
    },
  };
}
