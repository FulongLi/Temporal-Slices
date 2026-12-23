import { clamp, easeInOutCubic, lerp, smoothstep } from "../../engine/math";
import type { Tiles } from "./mosaic";

/**
 * Where every photograph is.
 *
 * The observer never moves; the photographs do. That keeps the arrangement
 * comfortable in a headset, where the observer's own head is the camera.
 *
 *   portrait   Each year is a layer at its own depth, and every tile stands on
 *              the line from the observer's eye through its cell, scaled to
 *              match. From the front the layers join into the face; from the
 *              side the face falls apart into the years it is made of.
 *   timeline   Each layer gathers into a dense slice, and the slices stand in
 *              line, turning toward the observer as they reach the present.
 *   year       One slice opens and its photographs surround the observer.
 *   photo      One photograph comes close.
 */

export const EYE = 20;
export const FOV = 34;
/** World height visible at the origin. */
export const VIEW_HEIGHT = 2 * EYE * Math.tan((FOV * Math.PI) / 360);
export const PORTRAIT_HEIGHT = 11.4;
/** Depth of the first and the last year in the portrait. */
const DEPTH = { first: -7.5, last: 4.5 };
const RING = { radius: 11, column: 0.152, row: 0.138 };

export interface LifePose {
  aspect: number;
  clock: number;
  /** Linear 0..1 progress of each passage; tiles follow with their own delays. */
  intro: number;
  time: number;
  open: number;
  select: number;
  /** Fractional age at the centre of the timeline. */
  cursor: number;
  /** Turn of the portrait. */
  yaw: number;
  pitch: number;
  /** Turn of the opened year around the observer. */
  look: number;
  lookUp: number;
  openAge: number;
  photo: number;
  hoverPhoto: number;
  /** Per-year light from pointing, 0..1. */
  light: Float32Array;
  still: boolean;
}

/** Arrays the renderer uploads: x, y, z, size · yaw, pitch, portrait tint, glow · shade, detail. */
export interface TileBuffers {
  place: Float32Array;
  turn: Float32Array;
  look: Float32Array;
}

export const createBuffers = (count: number): TileBuffers => ({
  place: new Float32Array(count * 4),
  turn: new Float32Array(count * 4),
  look: new Float32Array(count * 2),
});

export interface SlicePlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Slices stand in line like records in a crate; the present one faces the observer. */
export function slicePlace(offset: number, aspect: number): SlicePlace {
  const near = smoothstep(0, 1, Math.abs(offset));
  const side = Math.sign(offset);
  const far = Math.max(0, Math.abs(offset) - 1);
  const room = aspect < 1 ? 2.7 : 4.9;
  return {
    x: side * (near * room + far * 0.62),
    y: 0.95 + 0.0016 * far * far,
    z: lerp(1.2, -2.4, near) - far * 0.26,
    yaw: -side * near * 1.12,
  };
}

/** Columns, rows and cell size of one slice. */
export function sliceGrid(perYear: number, aspect: number) {
  const ratio = aspect < 1 ? 0.7 : 1.5;
  const cols = Math.max(1, Math.round(Math.sqrt(perYear * ratio)));
  const rows = Math.ceil(perYear / cols);
  const cell = Math.min((VIEW_HEIGHT * 0.52) / rows, (VIEW_HEIGHT * aspect * 0.8) / cols);
  return { cols, rows, cell };
}

/** Place of photograph `order` of `count` around the observer: angles from straight ahead. */
export function ringPlace(order: number, count: number, aspect: number, seedA: number, seedB: number) {
  const rows = aspect < 1 ? 6 : 4;
  const cols = Math.ceil(count / rows);
  const col = Math.floor(order / rows);
  const row = order % rows;
  const wide = aspect < 1 ? 0.125 : RING.column;
  return {
    angle: (col - (cols - 1) / 2) * wide + (seedA - 0.5) * 0.035 + (row % 2 ? wide * 0.28 : -wide * 0.08),
    rise: (row - (rows - 1) / 2) * (aspect < 1 ? 0.088 : RING.row) + (seedB - 0.5) * 0.018,
    radius: RING.radius + seedB * 2.2,
    size: (aspect < 1 ? 1.02 : 1.56) * (0.86 + seedA * 0.26),
  };
}

const TAU = Math.PI * 2;
/** Progress of one tile whose start is delayed by `delay` (0..1) within a passage. */
export const staggered = (p: number, delay: number, spread: number) => easeInOutCubic(clamp(p * (1 + spread) - delay * spread));

/** Write the place, turn and light of every tile. */
export function arrange(tiles: Tiles, pose: LifePose, out: TileBuffers) {
  const { count, years, perYear } = tiles;
  const { aspect, clock, still } = pose;
  const { place, turn, look } = out;
  const fit = Math.min(PORTRAIT_HEIGHT, (VIEW_HEIGHT * aspect * 0.98) / 0.8);
  const grid = sliceGrid(perYear, aspect);
  const cy = Math.cos(pose.yaw);
  const sy = Math.sin(pose.yaw);
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const closed = 0.035 * (1 - smoothstep(0.03, 0.3, Math.hypot(pose.yaw, pose.pitch)));
  const breath = still ? 0 : 0.1;
  const openShare = perYear > 0 ? 1 / perYear : 0;

  const slices = Array.from({ length: years }, (_, year) => slicePlace(year - pose.cursor, aspect));
  const depth = Float32Array.from({ length: years }, (_, year) => {
    const t = years > 1 ? year / (years - 1) : 1;
    return lerp(DEPTH.first, DEPTH.last, t) + breath * Math.sin(clock * 0.6 + year * 0.21);
  });
  let photosOpen = 0;
  for (let i = pose.openAge * perYear; i < (pose.openAge + 1) * perYear; i++) if (tiles.order[i] >= 0) photosOpen++;

  for (let i = 0; i < count; i++) {
    const year = tiles.year[i];
    const a = tiles.seed[i * 2];
    const b = tiles.seed[i * 2 + 1];
    const size0 = tiles.cell[i * 3 + 2];
    const light = pose.light[year];

    // ── Portrait: on the line of sight through its cell, at its year's depth ──
    let x: number;
    let y: number;
    let z = depth[year];
    let size: number;
    let shade = 1;
    if (size0 > 0) {
      const s = (EYE - z) / EYE;
      x = tiles.cell[i * 3] * fit * s;
      y = tiles.cell[i * 3 + 1] * fit * s;
      // Near the front, neighbours overlap a little, so small turns open no gaps in the face.
      size = size0 * fit * s * 1.02 + closed;
    } else {
      const angle = a * TAU + clock * 0.012 * (b > 0.5 ? 1 : -1);
      const r = 6.2 + b * 6;
      x = Math.cos(angle) * r;
      y = Math.sin(angle) * r * 0.8;
      size = 0.05 + a * 0.12;
      shade = 0.55;
    }
    let tileYaw = pose.yaw;
    let tilePitch = -pose.pitch;
    {
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      x = x1;
      const y1 = y * cp + z1 * sp;
      z = -y * sp + z1 * cp;
      y = y1;
    }
    let tint = 1;
    let glow = light * 0.85;

    // Arrival: photographs fall in from all around.
    if (pose.intro < 1) {
      const e = staggered(pose.intro, 0.25 + 0.75 * (0.65 * a + (0.35 * year) / years), 1.4);
      const angle = b * TAU + (1 - e) * 2.4;
      const r = 9 + a * 16;
      x = lerp(Math.cos(angle) * r, x, e);
      y = lerp(Math.sin(angle) * r * 0.7, y, e);
      z = lerp(-30 + b * 40, z, e);
      size *= lerp(1.8, 1, e);
      tileYaw += (1 - e) * (a - 0.5) * 5;
      tint = smoothstep(0.55, 1, e);
      shade *= smoothstep(0, 0.35, e);
    }

    // ── Timeline: its place in the dense slice of its year ──
    if (pose.time > 0) {
      const offset = year - pose.cursor;
      const e = staggered(pose.time, 0.55 * Math.min(1, Math.abs(offset) / 40) + 0.45 * a, 0.9);
      if (e > 0) {
        const slice = slices[year];
        const col = tiles.slot[i] % grid.cols;
        const row = Math.floor(tiles.slot[i] / grid.cols);
        const u = (col - (grid.cols - 1) / 2) * grid.cell;
        const v = ((grid.rows - 1) / 2 - row) * grid.cell;
        const swirl = still ? 0 : 4 * e * (1 - e);
        const lift = light * 0.22;
        x = lerp(x, slice.x + u * Math.cos(slice.yaw), e) + swirl * Math.cos(a * TAU + e * 4) * (0.6 + b * 1.6);
        y = lerp(y, slice.y + v + lift, e) + swirl * Math.sin(a * TAU + e * 4) * (0.6 + b * 1.4);
        z = lerp(z, slice.z - u * Math.sin(slice.yaw), e) + swirl * (b - 0.3) * 4;
        size = lerp(size, grid.cell * 0.94, e);
        tileYaw = lerp(tileYaw, slice.yaw, e) + swirl * (a - 0.5) * 3;
        tilePitch = lerp(tilePitch, 0, e) + swirl * (b - 0.5) * 2;
        tint *= 1 - e;
        glow += swirl * 0.28;
        const distance = Math.abs(offset);
        const rest = distance < 1 ? lerp(1, 0.62, distance) : 0.62 * Math.exp(-(distance - 1) * 0.045);
        shade = lerp(shade, rest * (1 + light * 0.5), e);
      }
    }

    // ── Year: around the observer ──
    let detail = 0;
    if (pose.open > 0) {
      const order = tiles.order[i];
      if (year === pose.openAge) {
        const e = staggered(pose.open, 0.6 * a + 0.4 * tiles.slot[i] * openShare, 0.8);
        const swirl = still ? 0 : 4 * e * (1 - e);
        let angle: number;
        let rise: number;
        let radius: number;
        let wide: number;
        if (order >= 0) {
          ({ angle, rise, radius, size: wide } = ringPlace(order, photosOpen, aspect, a, b));
          if (order === pose.hoverPhoto) wide *= 1.07;
        } else {
          // Repeats become a faint, distant shell.
          angle = (a - 0.5) * 2.6;
          rise = (b - 0.5) * 0.9;
          radius = 17 + ((a * 7.3) % 1) * 14;
          wide = 0.9 + b * 0.8;
        }
        angle += pose.look;
        rise += pose.lookUp + (still ? 0 : 0.004 * Math.sin(clock * 0.7 + a * TAU));
        const flat = Math.cos(rise) * radius;
        x = lerp(x, Math.sin(angle) * flat, e) + swirl * (a - 0.5) * 3;
        y = lerp(y, Math.sin(rise) * radius, e) + swirl * (b - 0.5) * 3;
        z = lerp(z, EYE - Math.cos(angle) * flat, e) + swirl * 1.5;
        size = lerp(size, wide, e);
        tileYaw = lerp(tileYaw, -angle, e) + swirl * (b - 0.5) * 2;
        tilePitch = lerp(tilePitch, rise, e);
        shade = lerp(shade, order >= 0 ? (order === pose.hoverPhoto ? 1.12 : 0.92) : 0.26, e);
        detail = order >= 0 ? smoothstep(0.3, 0.8, e) : 0;
        glow = glow * (1 - e) + swirl * 0.35 + (order === pose.hoverPhoto ? 0.25 * e : 0);

        // ── Photo ──
        if (pose.select > 0) {
          const s = easeInOutCubic(pose.select);
          if (order === pose.photo) {
            const near = 6.4;
            const height = 2 * near * Math.tan((FOV * Math.PI) / 360);
            const wideView = aspect >= 1;
            x = lerp(x, wideView ? -height * aspect * 0.13 : 0, s);
            y = lerp(y, wideView ? 0 : height * 0.13, s);
            z = lerp(z, EYE - near, s);
            size = lerp(size, wideView ? height * 0.68 : Math.min(height * 0.5, height * aspect * 0.88), s);
            tileYaw = lerp(tileYaw, wideView ? 0.07 : 0, s);
            tilePitch = lerp(tilePitch, 0, s);
            shade = lerp(shade, 1.05, s);
          } else shade *= lerp(1, 0.16, s);
        }
      } else {
        const e = staggered(pose.open, 0.5 * a, 0.5);
        z -= e * 14;
        shade *= 1 - e;
        size *= 1 - smoothstep(0.7, 1, e);
      }
    }

    place[i * 4] = x;
    place[i * 4 + 1] = y;
    place[i * 4 + 2] = z;
    place[i * 4 + 3] = size;
    turn[i * 4] = tileYaw;
    turn[i * 4 + 1] = tilePitch;
    turn[i * 4 + 2] = tint;
    turn[i * 4 + 3] = glow;
    look[i * 2] = shade;
    look[i * 2 + 1] = detail;
  }
}

/** The nearest tile under a point in normalised device coordinates, or -1. */
export function pickTile(out: TileBuffers, count: number, x: number, y: number, aspect: number) {
  const t = Math.tan((FOV * Math.PI) / 360);
  const dx = x * t * aspect;
  const dy = y * t;
  let best = -1;
  let nearest = Infinity;
  for (let i = 0; i < count; i++) {
    const size = out.place[i * 4 + 3];
    if (size < 0.01 || out.look[i * 2] < 0.02) continue;
    const px = out.place[i * 4];
    const py = out.place[i * 4 + 1];
    const pz = out.place[i * 4 + 2] - EYE;
    const yaw = out.turn[i * 4];
    const pitch = out.turn[i * 4 + 1];
    // Normal of a plane turned by pitch about X, then yaw about Y.
    const nx = Math.sin(yaw) * Math.cos(pitch);
    const ny = -Math.sin(pitch);
    const nz = Math.cos(yaw) * Math.cos(pitch);
    const denom = dx * nx + dy * ny - nz;
    if (Math.abs(denom) < 1e-5) continue;
    const d = (px * nx + py * ny + pz * nz) / denom;
    if (d <= 0.1 || d >= nearest) continue;
    const hx = dx * d - px;
    const hy = dy * d - py;
    const hz = -d - pz;
    const along = hx * Math.cos(yaw) - hz * Math.sin(yaw);
    const up = hx * Math.sin(yaw) * Math.sin(pitch) + hy * Math.cos(pitch) + hz * Math.cos(yaw) * Math.sin(pitch);
    // A little beyond the edge, so the seams of a slice are not holes.
    const reach = size * 0.54;
    if (Math.abs(along) <= reach && Math.abs(up) <= reach) {
      best = i;
      nearest = d;
    }
  }
  return best;
}
