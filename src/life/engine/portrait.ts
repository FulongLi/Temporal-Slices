import { add, clamp, cross, lerp, normalize, scale, sub, type TemporalLayout, type Vec3, vec3 } from "../../engine";
import type { Tiles } from "./mosaic";

/**
 * The portrait inside the block.
 *
 * It faces the observer wherever they stand. Every photograph stays in the
 * slice of its own year, but slides across it to where that slice meets the
 * line of sight through the photograph's cell of the face; so the years,
 * each at its own depth, always add up to one portrait. From the side a line
 * of sight crosses only some of the slices, and a cell whose year is not
 * among them passes to a photograph of a year that is.
 */

/** Depth left, as a fraction, once the block has gathered for the portrait. */
export const GATHER = 0.15;
/** Largest share of the view's height the front of the block may take. */
const FILL = 0.93;
/** Width of the portrait over its height. */
const PORTRAIT_ASPECT = 0.8;

export interface PortraitView {
  /** Distance of the eye from the centre of the block. */
  eye: number;
  /** Height of the portrait at the centre of the block. */
  height: number;
}

/** Where to stand, and how large the portrait is, so that it fits both the view and every slice. */
export function portraitView(layout: TemporalLayout, fov: number, aspect: number): PortraitView {
  const half = (layout.depth * GATHER) / 2;
  const view = 2 * Math.tan((fov * Math.PI) / 360);
  const tall = layout.sliceHeight * 0.98;
  const eye = Math.max(
    layout.sliceHeight / (view * FILL) + half,
    // In a narrow view the portrait's width decides; the glass may run past the edges.
    (tall * PORTRAIT_ASPECT) / (view * aspect * 0.98) - half,
  );
  // On the farthest slice, lines of sight have spread the most: it must still hold them.
  return { eye, height: (tall * eye) / (eye + half) };
}

/** How far behind the first slice a photograph may lie when seen from the side, world units: deeper, the glass would hide it. */
const REACH = 3.4;
/** Height of the portrait over the block's, seen from the side. */
const SIDE_HEIGHT = 0.86;

/** Where the portrait is seen from, and the upright plane facing that place. */
export interface Stand {
  eye: Vec3;
  centre: Vec3;
  right: Vec3;
  up: Vec3;
  /** Height of the portrait on that plane. */
  height: number;
}

/**
 * The portrait for an observer at `eye` looking toward `target`; `front`
 * (0..1) is how far they have come round to the block's front.
 */
export function standAt(layout: TemporalLayout, eye: Vec3, target: Vec3, front: number, view: PortraitView): Stand {
  const room = Math.max(0, layout.depth / 2 - 2.6);
  // From the side it stands a little further along, over the block's long face.
  const centre = vec3(0, 0, clamp(target.z - 2, -room, room) * (1 - front));
  const toEye = normalize(sub(eye, centre));
  const right = normalize(cross(vec3(0, 1, 0), toEye));
  return { eye, centre, right, up: cross(toEye, right), height: lerp(layout.sliceHeight * SIDE_HEIGHT, view.height, front) };
}

/** A point of the portrait, in fractions of its height, on the stand's plane. */
export const pointOn = (stand: Stand, x: number, y: number): Vec3 =>
  add(stand.centre, add(scale(stand.right, x * stand.height), scale(stand.up, y * stand.height)));

/** The run of slices (first, last) a line of sight through a point of the portrait meets, or null. */
export function slicesThrough(layout: TemporalLayout, stand: Stand, x: number, y: number, gathered = 1, from = 0): [number, number] | null {
  const { eye } = stand;
  const p = pointOn(stand, x, y);
  const [dx, dy, dz] = [p.x - eye.x, p.y - eye.y, p.z - eye.z];
  if (dz > -1e-3) return null;
  let near = 0;
  let far = Infinity;
  for (const [o, d, half] of [
    [eye.x, dx, layout.sliceWidth / 2 - 0.05],
    [eye.y, dy, layout.sliceHeight / 2 - 0.05],
  ]) {
    if (Math.abs(d) < 1e-6) continue;
    const a = (-half - o) / d;
    const b = (half - o) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (far <= near) return null;
  const spacing = layout.spacing * gathered;
  const at = (t: number) => (layout.frontZ * gathered - (eye.z + dz * t)) / spacing;
  const first = Math.max(from, Math.ceil(at(near)));
  const last = Math.min(layout.count - 1, Math.floor(at(far)));
  return first <= last ? [first, last] : null;
}

export interface FitOptions {
  /** 0..1 facing the front. */
  front: number;
  /** First slice not yet travelled through. */
  from: number;
  /** Whether a slice has photographs. */
  filled: (slice: number) => boolean;
  /** The photograph of a slice that suits a tile best. */
  choose: (slice: number, tile: number) => number;
  random: () => number;
}

/**
 * Keep every tile of the portrait in a slice its line of sight can meet:
 * its own year where possible, otherwise the one it is in, otherwise another.
 * Returns whether any tile moved to another slice.
 */
export function fitTiles(tiles: Tiles, layout: TemporalLayout, stand: Stand, options: FitOptions): boolean {
  const { front, from, filled, choose, random } = options;
  const gathered = lerp(1, GATHER, front);
  const reach = front > 0.9 ? layout.count : Math.ceil(lerp(REACH, layout.depth, front ** 2) / layout.spacing);
  let moved = false;
  for (let i = 0; i < tiles.portrait; i++) {
    const [x, y] = [tiles.cell[i * 3], tiles.cell[i * 3 + 1]];
    // Near the last years too little of the block is left to hold a face; it borrows the years gone by.
    const run = slicesThrough(layout, stand, x, y, gathered, front > 0.5 ? 0 : from) ?? slicesThrough(layout, stand, x, y, gathered);
    if (!run) continue;
    const first = run[0];
    const last = Math.min(run[1], first + reach);
    const now = tiles.year[i];
    const home = tiles.home[i];
    let next = now;
    if (home >= first && home <= last) next = home;
    else if (now < first || now > last) {
      // Any slice of the run that has photographs; failing that the nearest
      // beyond it, always the same one, so a tile at rest stays put.
      const span = last - first + 1;
      const start = Math.floor(random() * span);
      next = -1;
      for (let k = 0; next < 0 && k < span; k++) if (filled(first + ((start + k) % span))) next = first + ((start + k) % span);
      for (let k = 1; next < 0 && k < layout.count; k++) {
        if (last + k < layout.count && filled(last + k)) next = last + k;
        else if (first - k >= 0 && filled(first - k)) next = first - k;
      }
      if (next < 0) continue;
    }
    if (next === now) continue;
    tiles.year[i] = next;
    tiles.photo[i] = choose(next, i);
    moved = true;
  }
  return moved;
}

/** The slice whose photograph a ray meets in the portrait, or null. */
export function pickPortrait(tiles: Tiles, stand: Stand, origin: Vec3, dir: Vec3): number | null {
  const normal = cross(stand.right, stand.up);
  const along = dir.x * normal.x + dir.y * normal.y + dir.z * normal.z;
  if (Math.abs(along) < 1e-6) return null;
  const to = sub(stand.centre, origin);
  const t = (to.x * normal.x + to.y * normal.y + to.z * normal.z) / along;
  const p = sub(add(origin, scale(dir, t)), stand.centre);
  const x = (p.x * stand.right.x + p.y * stand.right.y + p.z * stand.right.z) / stand.height;
  const y = (p.x * stand.up.x + p.y * stand.up.y + p.z * stand.up.z) / stand.height;
  for (let i = 0; i < tiles.portrait; i++) {
    const half = tiles.cell[i * 3 + 2] / 2;
    if (Math.abs(x - tiles.cell[i * 3]) <= half && Math.abs(y - tiles.cell[i * 3 + 1]) <= half) return tiles.year[i];
  }
  return null;
}

/** Turning past the front by less than this settles on it, radians. */
export const FACE_REACH = 0.34;
