import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import { PAGE, THUMB, type LifePack } from "./pack";

/** Photographs across the texture of one year. */
export const DETAIL_COLS = 8;

/** Every photograph of the archive, small, a page to a layer. */
export function thumbTexture(pack: LifePack) {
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
  canvas.width = DETAIL_COLS * pack.cell;
  canvas.height = Math.max(1, Math.ceil(photos.length / DETAIL_COLS)) * pack.cell;
  const ctx = canvas.getContext("2d")!;
  await Promise.all(
    photos.map((photo, k) =>
      pack.draw(ctx, photo, (k % DETAIL_COLS) * pack.cell, Math.floor(k / DETAIL_COLS) * pack.cell, pack.cell),
    ),
  );
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  return texture;
}
