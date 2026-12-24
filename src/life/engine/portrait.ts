import { lerp, type TemporalLayout, type Vec3 } from "../../engine";
import type { Tiles } from "./mosaic";

/**
 * The portrait of the block.
 *
 * It is the block's cover: seen from the side, the photographs that make it
 * lie together on the face of the first slice. Turn the block to its front
 * and each goes back, along the observer's line of sight, into the slice of
 * its own year, so the picture stays while the years behind it open up.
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

/** Height of the portrait over the block's, as a cover seen from the side. */
const COVER_HEIGHT = 0.94;

/** The face of the first slice, which the portrait covers. */
export interface Cover {
  z: number;
  /** Height of the portrait on it. */
  height: number;
}

/** The cover once the observer has come `front` (0..1) of the way round to the block's front. */
export function coverAt(layout: TemporalLayout, view: PortraitView, front: number): Cover {
  const half = (layout.depth * GATHER) / 2;
  return {
    z: layout.frontZ * lerp(1, GATHER, front),
    // At the front, what stands `view.height` tall at the centre of the block.
    height: lerp(layout.sliceHeight * COVER_HEIGHT, (view.height * (view.eye - half)) / view.eye, front),
  };
}

/** The slice whose photograph a ray meets in the portrait, or null. */
export function pickPortrait(tiles: Tiles, cover: Cover, origin: Vec3, dir: Vec3): number | null {
  if (dir.z > -1e-6) return null;
  const t = (cover.z - origin.z) / dir.z;
  const x = (origin.x + dir.x * t) / cover.height;
  const y = (origin.y + dir.y * t) / cover.height;
  for (let i = 0; i < tiles.portrait; i++) {
    const half = tiles.cell[i * 3 + 2] / 2;
    if (Math.abs(x - tiles.cell[i * 3]) <= half && Math.abs(y - tiles.cell[i * 3 + 1]) <= half) return tiles.year[i];
  }
  return null;
}

/** Turning past the front by less than this settles on it, radians. */
export const FACE_REACH = 0.34;
