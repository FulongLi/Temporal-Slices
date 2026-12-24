import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import { PAGE, THUMB, type LifePack } from "./pack";

/** Photographs across the texture of one year. */
export const DETAIL_COLS = 8;

const thumbTextures = new WeakMap<LifePack, DataArrayTexture>();

/** Every photograph of the archive, small, a page to a layer. Shared by everything that shows the pack, for as long as it is shown. */
export function thumbTexture(pack: LifePack) {
  const made = thumbTextures.get(pack);
  if (made) return made;
  const side = PAGE * THUMB;
  const data = new Uint8Array(side * side * 4 * pack.thumbs.length);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  pack.thumbs.forEach((page, i) => {
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(page, 0, 0);
    data.set(ctx.getImageData(0, 0, side, side).data, i * side * side * 4);
  });
  const texture = new DataArrayTexture(data, side, side, pack.thumbs.length);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  thumbTextures.set(pack, texture);
  return texture;
}

/** Layer, column and row of a photograph in it. */
export function thumbPlace(photo: number): [number, number, number] {
  const k = photo % (PAGE * PAGE);
  return [Math.floor(photo / (PAGE * PAGE)), k % PAGE, Math.floor(k / PAGE)];
}

/** The photographs of one year at full size, side by side. */
export async function yearTexture(pack: LifePack, photos: number[]) {
  const canvas = document.createElement("canvas");
  const rows = Math.max(1, Math.ceil(photos.length / DETAIL_COLS));
  // Phones refuse canvases much larger than this.
  const cell = Math.min(pack.cell, Math.floor(Math.sqrt(16e6 / (DETAIL_COLS * rows))));
  canvas.width = DETAIL_COLS * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext("2d")!;
  await Promise.all(
    photos.map((photo, k) =>
      pack.draw(ctx, photo, (k % DETAIL_COLS) * cell, Math.floor(k / DETAIL_COLS) * cell, cell),
    ),
  );
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  return texture;
}
