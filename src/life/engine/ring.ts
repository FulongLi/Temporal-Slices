import { clamp, easeInOutCubic, lerp, smoothstep } from "../../engine";
import { seeded } from "./mosaic";

/**
 * Inside a year: its photographs leave the slice the observer has just come
 * through and open out into a ring around them.
 *
 * Coordinates are the moment's own: the observer arrives at z = 0 moving
 * toward -z and comes to rest at z = -`rest`.
 */

const RADIUS = 11.8;
/** Loose, faint repeats beyond the ring, so the space does not end there. */
export const ECHOES = 90;
/** Too few photographs would only be seen repeating, so a quiet year stays quiet. */
export const echoesFor = (count: number) => (count < 12 ? 0 : ECHOES);

export interface RingPose {
  /** 0..1, from lying in the slice to standing in the ring. */
  open: number;
  /** 0..1 while one year gives way to another. */
  shown: number;
  /** 0..1 as photograph `photo` is held up. */
  select: number;
  photo: number;
  hover: number;
  look: { yaw: number; pitch: number };
  clock: number;
  aspect: number;
  fov: number;
  rest: number;
  /** The slice as it stands when the observer meets it. */
  slice: { z: number; width: number; height: number; cols: number; rows: number };
}

/** Per photograph: x, y, z, size · yaw, pitch, shade, glow. */
export interface RingBuffers {
  place: Float32Array;
  look: Float32Array;
}

export const createRingBuffers = (count: number): RingBuffers => ({
  place: new Float32Array(count * 4),
  look: new Float32Array(count * 4),
});

const random = seeded(23);
const SEEDS = Float32Array.from({ length: 1024 }, () => random());

/** Rows and columns of the ring, the angle between columns, and how much larger than usual its photographs are: few stand larger. */
function ringGrid(count: number, tall: boolean) {
  const full = tall ? 6 : 4;
  // One, two or three stand side by side (on a tall screen, one above another).
  if (count <= 3) return { rows: tall ? Math.max(1, count) : 1, cols: tall ? 1 : Math.max(1, count), wide: 0.38, grow: tall ? 1.9 : 2.3 };
  const rows = count <= (tall ? 8 : 6) ? full / 2 : count <= (tall ? 20 : 24) ? (tall ? 4 : 3) : full;
  const grow = full / rows;
  return { rows, cols: Math.ceil(count / rows), wide: (tall ? 0.125 : 0.152) * grow, grow };
}

/** How far to either side the ring asks one to look, radians. */
export const ringReach = (count: number) => {
  const { cols, wide } = ringGrid(count, false);
  return clamp((cols * wide) / 2 - 0.25, 0.35, 2.2);
};

/** A photograph's place in the ring: angles from straight ahead, distance and size. */
export function ringPlace(order: number, count: number, aspect: number) {
  const a = SEEDS[(order * 2) % 1024];
  const b = SEEDS[(order * 2 + 1) % 1024];
  const tall = aspect < 1;
  const { rows, cols, wide, grow } = ringGrid(count, tall);
  const col = Math.floor(order / rows);
  const row = order % rows;
  return {
    angle: (col - (cols - 1) / 2) * wide + (a - 0.5) * 0.035 + (row % 2 ? wide * 0.28 : -wide * 0.08),
    rise: (row - (rows - 1) / 2) * (tall ? 0.088 : 0.138) * grow + (b - 0.5) * 0.018,
    radius: RADIUS + b * 2.2,
    size: (tall ? 1.02 : 1.56) * grow * (0.86 + a * 0.26),
  };
}

/** Place `count` photographs and, after them, the echoes. */
export function arrangeRing(count: number, pose: RingPose, out: RingBuffers) {
  const { slice, rest, look, aspect } = pose;
  const cell = slice.width / slice.cols;
  const total = out.place.length / 4;
  const chosen = easeInOutCubic(pose.select);
  for (let i = 0; i < total; i++) {
    const echo = i >= count;
    const a = SEEDS[(i * 2) % 1024];
    const b = SEEDS[(i * 2 + 1) % 1024];
    let angle: number;
    let rise: number;
    let radius: number;
    let size: number;
    if (echo) {
      angle = (a - 0.5) * 2.8;
      rise = (b - 0.5) * 1;
      radius = 17 + ((a * 7.3) % 1) * 14;
      size = 0.8 + b * 0.8;
    } else ({ angle, rise, radius, size } = ringPlace(i, count, aspect));
    // The other year withdraws into the distance.
    const gone = 1 - easeInOutCubic(clamp(pose.shown * 1.5 - a * 0.5));
    angle += look.yaw;
    rise += look.pitch + 0.004 * Math.sin(pose.clock * 0.7 + a * 6.283);
    radius += gone * 16;
    size *= 1 - smoothstep(0.55, 1, gone);
    const flat = Math.cos(rise) * radius;
    let x = Math.sin(angle) * flat;
    let y = Math.sin(rise) * radius;
    let z = -rest - Math.cos(angle) * flat;
    let yaw = -angle;
    let pitch = rise;
    let shade = echo ? 0.2 : 0.95;
    let glow = 0;

    const e = easeInOutCubic(clamp(pose.open * 1.35 - a * 0.35));
    if (e < 1) {
      if (echo) size *= e;
      else {
        const k = i % (slice.cols * slice.rows);
        const col = k % slice.cols;
        const row = Math.floor(k / slice.cols);
        const from = { x: (col + 0.5) * cell - slice.width / 2, y: slice.height / 2 - (row + 0.5) * (slice.height / slice.rows) };
        const swirl = 4 * e * (1 - e);
        x = lerp(from.x, x, e);
        y = lerp(from.y, y, e);
        // Away from the observer at once: they are about to pass through.
        z = lerp(slice.z, z, 1 - (1 - e) ** 1.6);
        size = lerp(cell, size, e);
        yaw = lerp(0, yaw, e) + swirl * (b - 0.5) * 0.9;
        pitch = lerp(0, pitch, e);
        glow = swirl * 0.3;
      }
    }

    if (!echo && i === pose.hover) {
      size *= 1.06;
      shade = 1.1;
      glow += 0.3;
    }
    if (chosen > 0) {
      if (i === pose.photo && !echo) {
        const near = 6.4;
        const height = 2 * near * Math.tan((pose.fov * Math.PI) / 360);
        const wide = aspect >= 1;
        x = lerp(x, wide ? -height * aspect * 0.13 : 0, chosen);
        y = lerp(y, wide ? 0 : height * 0.13, chosen);
        z = lerp(z, -rest - near, chosen);
        size = lerp(size, wide ? height * 0.68 : Math.min(height * 0.5, height * aspect * 0.88), chosen);
        yaw = lerp(yaw, wide ? 0.07 : 0, chosen);
        pitch = lerp(pitch, 0, chosen);
        shade = lerp(shade, 1, chosen);
      } else shade *= lerp(1, 0.13, chosen);
    }
    out.place.set([x, y, z, size], i * 4);
    out.look.set([yaw, pitch, shade * (1 - gone * 0.7), glow], i * 4);
  }
}

/** The photograph a ray from (0, 0, eyeZ) meets first, or null. `x`, `y` are the ray's slopes. */
export function pickInRing(count: number, out: RingBuffers, eyeZ: number, x: number, y: number): number | null {
  let best: number | null = null;
  let nearest = Infinity;
  for (let i = 0; i < count; i++) {
    const [px, py, pz, size] = out.place.subarray(i * 4, i * 4 + 4);
    const away = eyeZ - pz;
    // Photographs face the observer, so comparing directions is enough.
    const reach = (size / 2 / away) * 1.02;
    if (away > 0.2 && away < nearest && Math.abs(px / away - x) <= reach && Math.abs(py / away - y) <= reach) {
      best = i;
      nearest = away;
    }
  }
  return best;
}
