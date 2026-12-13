// A regulation 400m oval: two 84.39m straights joined by two semicircles of
// 36.5m radius at the inside edge of lane 1. Positions are in metres, on the
// XZ plane, y up. Runners go counterclockwise seen from above, so the infield
// is always on their left.
//
// t in [0, 1) runs once around. d is the distance outward from the inside
// edge: lane k (1-based) spans d = (k-1)·LANE_W to k·LANE_W.

export const R0 = 36.5;
export const STRAIGHT = 84.39;
export const LANE_W = 1.22;
export const LANES = 8;
export const TRACK_IN = -0.35;
export const TRACK_OUT = LANES * LANE_W + 0.6;

const PERIM0 = 2 * STRAIGHT + 2 * Math.PI * R0;
const FA = STRAIGHT / PERIM0;
const FB = (Math.PI * R0) / PERIM0;

export const laneCenter = (k) => (k - 0.5) * LANE_W;

// Where the race starts and ends: 70% of the way down the home straight, so
// the finish comes at the end of a long straight.
export const T_START = 0.7 * FA;

// Landmarks: the 45° points of both bends (the stadium's four corners), and
// where the back straight begins and ends.
export const T_CORNERS = [FA + FB * 0.25, FA + FB * 0.75, 2 * FA + FB * 1.25, 2 * FA + FB * 1.75];
export const T_BACK_STRAIGHT = [FA + FB, 2 * FA + FB];

const wrap = (t) => ((t % 1) + 1) % 1;

// Fills `out` with position (x, z), direction of travel (tx, tz) and the
// outward normal (nx, nz) at (t, d).
export function frame(t, d, out = {}) {
  t = wrap(t);
  const r = R0 + d;
  let x, z, tx, tz;
  if (t < FA) {
    const s = t / FA;
    x = -STRAIGHT / 2 + s * STRAIGHT;
    z = r;
    tx = 1;
    tz = 0;
  } else if (t < FA + FB) {
    const a = ((t - FA) / FB) * Math.PI;
    x = STRAIGHT / 2 + r * Math.sin(a);
    z = r * Math.cos(a);
    tx = Math.cos(a);
    tz = -Math.sin(a);
  } else if (t < 2 * FA + FB) {
    const s = (t - FA - FB) / FA;
    x = STRAIGHT / 2 - s * STRAIGHT;
    z = -r;
    tx = -1;
    tz = 0;
  } else {
    const a = ((t - 2 * FA - FB) / FB) * Math.PI;
    x = -STRAIGHT / 2 - r * Math.sin(a);
    z = -r * Math.cos(a);
    tx = -Math.cos(a);
    tz = Math.sin(a);
  }
  out.x = x;
  out.z = z;
  out.tx = tx;
  out.tz = tz;
  out.nx = -tz;
  out.nz = tx;
  return out;
}

export const perimeter = (d) => 2 * STRAIGHT + 2 * Math.PI * (R0 + d);

// Yaw that turns an object's local +Z to face back down the track (toward an
// oncoming runner); its local +X then points outward across the lanes.
export const yawFacingRunner = (f) => Math.atan2(-f.tx, -f.tz);
// Yaw that turns local +Z to point along the direction of travel.
export const yawAlong = (f) => Math.atan2(f.tx, f.tz);

// Places an object at (t, d, y) facing an oncoming runner.
export function place(obj, t, d, y = 0, facing = "runner") {
  const f = frame(t, d);
  obj.position.set(f.x, y, f.z);
  obj.rotation.set(0, facing === "runner" ? yawFacingRunner(f) : yawAlong(f), 0);
  return obj;
}

// Lays a flat plane on the ground at (t, d) with the top of its texture
// pointing along the direction of travel, like paint on the track.
export function paint(mesh, t, d, y = 0.012) {
  const f = frame(t, d);
  mesh.position.set(f.x, y, f.z);
  mesh.rotation.set(-Math.PI / 2, Math.atan2(-f.tx, -f.tz), 0, "YXZ");
  return mesh;
}
