import type { TemporalLayout, Vec3 } from "../../engine";
import type { Tiles } from "./mosaic";

/**
 * The portrait inside the block.
 *
 * Every year is a slice at its own depth and holds a scattered share of the
 * portrait's photographs. Each photograph lies on the line of sight from one
 * place, straight ahead of the block, through its cell of the portrait; so
 * from there, and only from there, all the years together make one face.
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

/** The year whose photograph a ray meets in the gathered portrait, or null. */
export function pickPortrait(tiles: Tiles, height: number, origin: Vec3, dir: Vec3): number | null {
  if (Math.abs(dir.z) < 1e-6) return null;
  const t = -origin.z / dir.z;
  const x = (origin.x + dir.x * t) / height;
  const y = (origin.y + dir.y * t) / height;
  for (let i = 0; i < tiles.portrait; i++) {
    const half = tiles.cell[i * 3 + 2] / 2;
    if (Math.abs(x - tiles.cell[i * 3]) <= half && Math.abs(y - tiles.cell[i * 3 + 1]) <= half) return tiles.year[i];
  }
  return null;
}

/** Turning past the front by less than this settles on it, radians. */
export const FACE_REACH = 0.34;
