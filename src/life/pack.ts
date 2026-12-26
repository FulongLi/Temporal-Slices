import { withRetry } from "../engine/retry";
import type { Picture } from "./engine/mosaic";

/** What the family wrote; every part may be missing. */
export interface LifeWords {
  /** Calendar year of death. */
  death?: number;
  /** A line under the name. */
  dedication?: string;
  /** The line at the end of the block, where the portrait comes together again. */
  closing?: string;
  /** A line about a year, by age. */
  notes?: Record<string, string>;
  /** The day each photograph was taken, "1984-09-05", where its file says so. */
  dates?: (string | null)[];
  /** What to remember about a photograph, by its id. */
  captions?: Record<string, string>;
}

/** An archive of one life, ready to draw. */
export interface LifePack extends LifeWords {
  name: string;
  /** The photographs are placeholders, not this person's own. */
  sample: boolean;
  /** Calendar year of birth, when known. */
  birth: number | null;
  /** Photograph ids for every age. */
  years: number[][];
  /** How many of each age's photographs belong to its first half. */
  halves?: number[];
  /** Average colour of every photograph, sRGB bytes. */
  average: number[][];
  portrait: Picture;
  /** Page naming the photographs' authors and licences. */
  credits?: string;
  /** Thumbnails, PAGE × PAGE to a page. */
  thumbs: CanvasImageSource[];
  /** Pixels per photograph in the detail sheets. */
  cell: number;
  /** Draw one photograph into a square. */
  draw(ctx: CanvasRenderingContext2D, photo: number, x: number, y: number, size: number): Promise<void>;
}

export const THUMB = 64;
export const PAGE = 32;
const SHEET = { cols: 8, rows: 6 };
const PORTRAIT = { width: 256, height: 320 };

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true })! };
}

const loadImage = (url: string) =>
  withRetry(
    () =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(`Could not load ${url}`));
        image.src = url;
      }),
  );

async function loadPortrait(url: string): Promise<Picture> {
  const image = await loadImage(url);
  const { width, height } = PORTRAIT;
  const { ctx } = canvasOf(width, height);
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}

interface PackFile extends LifeWords {
  name: string;
  sample: boolean;
  birth: number | null;
  cell: number;
  years: number[][];
  halves?: number[];
  average: number[][];
  thumbs: string[];
  sheets: string[];
  portrait?: string;
  credits?: string;
}

/**
 * The archive to show. One built by scripts/build-life-pack.py lives in
 * public/local/, so only the dev server and builds made with
 * VITE_INCLUDE_LOCAL=1 have it; otherwise it is the committed demonstration.
 */
export async function loadPack(base: string): Promise<LifePack> {
  if (import.meta.env.DEV || import.meta.env.VITE_INCLUDE_LOCAL === "1") {
    // The dev server answers a missing file with a page, which is not JSON.
    const own = await readPack(`${base}local/life/`).catch(() => null);
    if (own) return openPack(own, `${base}local/life/`, base);
  }
  return openPack(await readPack(`${base}life/demo/`), `${base}life/demo/`, base);
}

async function readPack(folder: string): Promise<PackFile> {
  const response = await fetch(`${folder}pack.json`);
  if (!response.ok) throw new Error(`Could not load the archive (${response.status})`);
  return response.json();
}

async function openPack(file: PackFile, folder: string, base: string): Promise<LifePack> {
  const [portrait, ...thumbs] = await Promise.all([
    loadPortrait(file.portrait ? folder + file.portrait : `${base}life/portrait.webp`),
    ...file.thumbs.map((t) => loadImage(folder + t)),
  ]);
  const sheets = new Map<number, Promise<HTMLImageElement>>();
  const per = SHEET.cols * SHEET.rows;
  return {
    ...file,
    credits: file.credits && folder + file.credits,
    portrait,
    thumbs,
    async draw(ctx, photo, x, y, size) {
      const index = Math.floor(photo / per);
      let sheet = sheets.get(index);
      if (!sheet) {
        sheet = loadImage(folder + file.sheets[index]);
        sheets.set(index, sheet);
        sheet.catch(() => sheets.delete(index));
      }
      const k = photo % per;
      const c = file.cell;
      ctx.drawImage(await sheet, (k % SHEET.cols) * c, Math.floor(k / SHEET.cols) * c, c, c, x, y, size, size);
    },
  };
}
