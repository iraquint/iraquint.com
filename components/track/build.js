import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { frame, perimeter } from "./oval";

// The stadium's set pieces. Each builder returns an Object3D, plus an
// `update(dt, time, ...)` where it moves.

const HASH = /* glsl */ `
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

// ---------------------------------------------------------------- bands

// A band that follows the oval between edge A (d0, y0) and edge B (d1, y1).
// Flat when y0 === y1, a wall facing the infield when d0 === d1 and y0 < y1.
// UVs run u along the band in metres / uScale and v across it from 0 to 1;
// with `world`, uv is the ground position / uScale instead (for grass).
// Walls are seen from the infield, where travel runs right to left, so wall
// text needs `flipU` to read forwards.
export function band({ d0, d1, y0 = 0, y1 = y0, t0 = 0, t1 = 1, segments = 480, uScale = 1, world = false, flipU = false }) {
  const pos = [];
  const uv = [];
  const nrm = [];
  const idx = [];
  const f = {};
  const wall = d0 === d1;
  const along = perimeter((d0 + d1) / 2) * (t1 - t0);
  for (let i = 0; i <= segments; i++) {
    const t = t0 + ((t1 - t0) * i) / segments;
    const u = (along * i) / segments / uScale;
    frame(t, d0, f);
    // Normals are set, not computed: the infield's inner edge collapses to
    // a point on the bends, and degenerate triangles there gave zero-length
    // normals, which light to NaN and bloom into black holes.
    const n = wall ? [-f.nx, 0, -f.nz] : [0, 1, 0];
    nrm.push(...n, ...n);
    pos.push(f.x, y0, f.z);
    uv.push(world ? f.x / uScale : flipU ? -u : u, world ? f.z / uScale : 0);
    frame(t, d1, f);
    pos.push(f.x, y1, f.z);
    uv.push(world ? f.x / uScale : flipU ? -u : u, world ? f.z / uScale : 1);
    if (i < segments) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- sky

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main() {
        float h = vDir.y;
        vec3 horizon = vec3(1.0, 0.45, 0.26);
        vec3 mid = vec3(0.45, 0.14, 0.42);
        vec3 top = vec3(0.025, 0.025, 0.1);
        vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.16, h));
        col = mix(col, top, smoothstep(0.12, 0.62, h));
        vec3 cell = floor(vDir * 300.0);
        float star = step(0.9972, hash(cell)) * smoothstep(0.18, 0.45, h);
        col += star * (0.55 + 0.45 * sin(uTime * 2.3 + hash(cell + 3.0) * 40.0));
        col = mix(vec3(0.06, 0.03, 0.08), col, smoothstep(-0.08, 0.0, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  sky.renderOrder = -1;
  sky.update = (time, camera) => {
    mat.uniforms.uTime.value = time;
    sky.position.copy(camera.position);
  };
  return sky;
}

// ---------------------------------------------------------------- skyline

export function makeSkyline(count) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vPos;
      varying vec3 vN;
      varying float vSeed;
      void main() {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      varying vec3 vPos;
      varying vec3 vN;
      varying float vSeed;
      ${HASH}
      void main() {
        vec3 col = vec3(0.035, 0.03, 0.07);
        float side = 1.0 - abs(vN.y);
        vec2 g = vec2((vPos.x + vPos.z) * 0.45, vPos.y * 0.55);
        vec2 cell = floor(g);
        vec2 f = fract(g);
        float win = step(0.2, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.8);
        float lit = step(0.7, hash12(cell + vSeed * 91.0));
        vec3 warm = mix(vec3(1.0, 0.72, 0.42), vec3(0.62, 0.82, 1.0), step(0.6, vSeed));
        col += warm * win * lit * side * 0.55;
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 320 + Math.random() * 280;
    const h = 20 + Math.pow(Math.random(), 2.2) * 150;
    p.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.85);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + (Math.random() - 0.5) * 0.4);
    s.set(10 + Math.random() * 24, h, 10 + Math.random() * 24);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  return mesh;
}

// ---------------------------------------------------------------- crowd

const CROWD_COLORS = ["#d4ff3f", "#ff3d7f", "#5ff3ff", "#f5f2ea", "#ff7a2e", "#3046ff", "#ffd23f", "#24242e", "#e4572e", "#24242e", "#f5f2ea"];

// Fans on every step of the stands. They bob when excited, and a wave runs
// round the stadium all night. All of it happens in the vertex shader.
export function makeCrowd({ rows, rowDepth, firstRow, stepY, spacing }) {
  const body = new THREE.BoxGeometry(0.44, 0.56, 0.3);
  body.translate(0, 0.28, 0);
  const head = new THREE.IcosahedronGeometry(0.13, 0);
  head.translate(0, 0.7, 0);
  const geo = mergeGeometries([body.toNonIndexed(), head.index ? head.toNonIndexed() : head]);

  const seats = [];
  for (let i = 0; i < rows; i++) {
    const d = firstRow + i * rowDepth + rowDepth * 0.5;
    const y = stepY(i);
    const n = Math.floor(perimeter(d) / spacing);
    for (let j = 0; j < n; j++) {
      if (Math.random() < 0.12) continue;
      seats.push([(j + (Math.random() - 0.5) * 0.3) / n, d + (Math.random() - 0.5) * 0.2, y]);
    }
  }

  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0.3 } };
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcite = uniforms.uExcite;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uExcite;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        #include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float seed = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float ang = atan(ip.z, ip.x * 0.6);
        float wave = smoothstep(0.82, 1.0, sin(ang - uTime * 1.4));
        float jump = max(0.0, sin(uTime * (7.0 + seed * 5.0) + seed * 40.0));
        transformed.y += wave * 0.5 + jump * jump * 0.3 * uExcite * step(0.25, seed);
        // Arms up in the wave: stretch the body upward.
        transformed.y += position.y * wave * 0.25;
        `,
      );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, seats.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const f = {};
  seats.forEach(([t, d, y], i) => {
    frame(t, d, f);
    p.set(f.x, y, f.z);
    q.setFromAxisAngle(up, Math.atan2(f.tz, -f.tx));
    const s = 0.9 + Math.random() * 0.25;
    one.set(s, s, s);
    m.compose(p, q, one);
    mesh.setMatrixAt(i, m);
    c.set(CROWD_COLORS[(Math.random() * CROWD_COLORS.length) | 0]).multiplyScalar(0.55 + Math.random() * 0.45);
    mesh.setColorAt(i, c);
  });

  // Phone flashes: a sparse subset of seats that blink white now and then.
  const nFlash = Math.min(seats.length, Math.floor(seats.length / 12));
  const fpos = new Float32Array(nFlash * 3);
  const fseed = new Float32Array(nFlash);
  for (let i = 0; i < nFlash; i++) {
    const [t, d, y] = seats[(Math.random() * seats.length) | 0];
    frame(t, d, f);
    fpos.set([f.x, y + 0.85, f.z], i * 3);
    fseed[i] = Math.random();
  }
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute("position", new THREE.BufferAttribute(fpos, 3));
  fgeo.setAttribute("aSeed", new THREE.BufferAttribute(fseed, 1));
  const fmat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: uniforms.uTime, uExcite: uniforms.uExcite, uScale: { value: 300 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uExcite;
      uniform float uScale;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float f = fract(uTime * (0.08 + aSeed * 0.12) * (0.6 + uExcite * 2.4) + aSeed * 17.0);
        vA = pow(max(0.0, 1.0 - abs(f - 0.5) * 60.0), 1.5);
        gl_PointSize = (0.9 * uScale) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.0, 0.5, d)) * vA;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * 4.0, a);
      }
    `,
  });
  const flashes = new THREE.Points(fgeo, fmat);

  const group = new THREE.Group();
  group.add(mesh, flashes);
  group.uniforms = uniforms;
  group.setPointScale = (h) => (fmat.uniforms.uScale.value = h * 0.5);
  return group;
}

// ---------------------------------------------------------------- floodlights

export function makeFloodlight({ panelTex, glowTex, at, height = 52 }) {
  const g = new THREE.Group();
  g.position.copy(at);
  const metal = new THREE.MeshStandardMaterial({ color: 0x23252e, metalness: 0.7, roughness: 0.45 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.1, height, 10), metal);
  pole.position.y = height / 2;
  g.add(pole);

  const head = new THREE.Group();
  head.position.y = height + 3;
  // lookAt takes world coordinates, so both aim at a point in the infield.
  const aim = new THREE.Vector3(at.x * 0.15, 0, at.z * 0.15);
  head.lookAt(aim);
  const box = new THREE.Mesh(new THREE.BoxGeometry(13, 8, 1.2), metal);
  head.add(box);
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(12.2, 7.4),
    new THREE.MeshBasicMaterial({ map: panelTex, color: new THREE.Color(3.2, 3.1, 2.9), toneMapped: false }),
  );
  panel.position.z = 0.62;
  head.add(panel);
  g.add(head);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: 0xfff0d8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, fog: false }),
  );
  glow.scale.setScalar(46);
  glow.position.set(0, height + 3, 0);
  g.add(glow);

  // A faint beam of light through the haze toward the infield.
  const len = 95;
  const beamGeo = new THREE.CylinderGeometry(3, 26, len, 32, 1, true);
  beamGeo.translate(0, -len / 2, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beam = new THREE.Mesh(
    beamGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0.055 } },
      vertexShader: /* glsl */ `
        varying float vT;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          vT = uv.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vT;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          float rim = pow(abs(dot(vN, vView)), 1.5);
          float a = pow(vT, 1.8) * rim * uOpacity;
          gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a, 1.0);
        }
      `,
    }),
  );
  beam.position.y = height + 3;
  beam.lookAt(aim);
  g.add(beam);
  return g;
}

// ---------------------------------------------------------------- pacers

// A glowing stick-figure runner, posed procedurally. `pose(phase, run)`
// sets a stride; run blends between standing (0) and full sprint (1).
export function makeRunner(color) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 0.9, roughness: 0.5 });
  const limb = (len, r) => {
    const g = new THREE.CapsuleGeometry(r, len, 4, 8);
    g.translate(0, -len / 2 - r, 0);
    return new THREE.Mesh(g, mat);
  };
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.98;
  root.add(pelvis);

  const torso = new THREE.Group();
  pelvis.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.42, 4, 8), mat);
  chest.position.y = 0.32;
  torso.add(chest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mat);
  head.position.y = 0.78;
  torso.add(head);

  const arm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.22 * side, 0.58, 0);
    const upper = limb(0.24, 0.055);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.33;
    elbow.add(limb(0.22, 0.05));
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow };
  };
  const leg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(0.1 * side, 0, 0);
    hip.add(limb(0.36, 0.07));
    const knee = new THREE.Group();
    knee.position.y = -0.48;
    knee.add(limb(0.36, 0.06));
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee };
  };
  const L = { arm: arm(-1), leg: leg(-1) };
  const R = { arm: arm(1), leg: leg(1) };

  root.pose = (phase, run) => {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    torso.rotation.x = 0.22 * run;
    pelvis.position.y = 0.98 + Math.abs(s) * 0.07 * run - 0.04 * run;
    for (const [side, k] of [
      [L, 1],
      [R, -1],
    ]) {
      const ss = s * k;
      const cc = c * k;
      side.leg.hip.rotation.x = -ss * 0.95 * run;
      side.leg.knee.rotation.x = (0.25 + 1.45 * Math.max(0, cc) + 0.3 * Math.max(0, -ss)) * run + 0.02;
      side.arm.shoulder.rotation.x = ss * 1.0 * run;
      side.arm.shoulder.rotation.z = -0.12 * k * (1 - run * 0.5);
      side.arm.elbow.rotation.x = -(0.25 + 1.25 * run);
    }
  };
  root.pose(0, 0);
  return root;
}

// ---------------------------------------------------------------- particles

// One pool of additive points for fireworks, confetti and gate sparks.
export class Particles {
  constructor(max = 4000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 400 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aSize;
        uniform float uScale;
        varying vec3 vC;
        varying float vA;
        void main() {
          vC = aColor;
          vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = (1.0 - smoothstep(0.05, 0.5, d)) * vA;
          gl_FragColor = vec4(vC * 2.5, a);
        }
      `,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }

  emit({ n, at, speed = [8, 14], up = 0, spread = 1, colors, life = [1.4, 2.2], gravity = -6, drag = 1.2, size = [0.5, 0.9] }) {
    const c = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      // Uniform direction on a sphere, flattened by `spread`.
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const v = speed[0] + Math.random() * (speed[1] - speed[0]);
      this.pos.set([at.x, at.y, at.z], i * 3);
      this.vel.set([r * Math.cos(a) * v * spread, u * v + up, r * Math.sin(a) * v * spread], i * 3);
      c.set(colors[(Math.random() * colors.length) | 0]);
      this.col.set([c.r, c.g, c.b], i * 3);
      this.life[i] = life[0] + Math.random() * (life[1] - life[0]);
      this.age[i] = 0;
      this.grav[i] = gravity;
      this.drag[i] = drag;
      this.size[i] = size[0] + Math.random() * (size[1] - size[0]);
      this.alpha[i] = 1;
    }
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.alpha[i] <= 0) continue;
      any = true;
      this.age[i] += dt;
      const k = this.age[i] / this.life[i];
      if (k >= 1) {
        this.alpha[i] = 0;
        continue;
      }
      const j = i * 3;
      const damp = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= damp;
      this.vel[j + 1] = this.vel[j + 1] * damp + this.grav[i] * dt;
      this.vel[j + 2] *= damp;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      // Hold bright, then fade, with a little sparkle.
      this.alpha[i] = (1 - k * k) * (0.75 + 0.25 * Math.sin(this.age[i] * 40 + i));
    }
    if (any || this.dirty) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aAlpha.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
    }
    this.dirty = any;
  }
}
