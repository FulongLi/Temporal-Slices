import { seeded, type Picture } from "./engine/mosaic";

/** An archive of one life, ready to draw. */
export interface LifePack {
  name: string;
  /** The photographs are placeholders, not this person's own. */
  sample: boolean;
  /** Calendar year of birth, when known. */
  birth: number | null;
  /** Photograph ids for every age. */
  years: number[][];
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

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${url}`));
    image.src = url;
  });
}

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

interface PackFile {
  name: string;
  sample: boolean;
  birth: number | null;
  cell: number;
  years: number[][];
  average: number[][];
  thumbs: string[];
  sheets: string[];
  portrait?: string;
  credits?: string;
}

/**
 * The archive built by scripts/build-life-pack.py, if there is one. It lives
 * in public/local/, so only the dev server and builds made with
 * VITE_INCLUDE_LOCAL=1 have it; everywhere else drawn placeholders stand in.
 */
export async function loadPack(base: string): Promise<LifePack> {
  if (import.meta.env.DEV || import.meta.env.VITE_INCLUDE_LOCAL === "1") {
    const folder = `${base}local/life/`;
    const file = await fetch(`${folder}pack.json`)
      .then((r) => (r.ok ? (r.json() as Promise<PackFile>) : null))
      // The dev server answers a missing file with a page, which is not JSON.
      .catch(() => null);
    if (file) {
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
  }
  return drawnPack(await loadPortrait(`${base}life/portrait.webp`));
}

// ─── Placeholders ───────────────────────────────────────────────────────

/** A simple landscape, different for every seed: sky, light, and hills, sea or a skyline. */
function paint(ctx: CanvasRenderingContext2D, photo: number, x: number, y: number, size: number) {
  const random = seeded(photo * 977 + 13);
  const kind = photo % 3;
  const hue = [28, 205, 340, 190, 45, 260, 120][Math.floor(random() * 7)] + random() * 20;
  const day = 0.18 + random() * 0.62;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(size, size);
  const sky = ctx.createLinearGradient(0, 0, 0, 1);
  sky.addColorStop(0, `hsl(${hue + 30} 26% ${day * 70}%)`);
  sky.addColorStop(0.65, `hsl(${hue} 40% ${day * 100}%)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = `hsl(${hue + 15} 90% ${70 + day * 25}%)`;
  ctx.beginPath();
  ctx.arc(0.2 + random() * 0.6, 0.2 + random() * 0.3, 0.05 + random() * 0.08, 0, 7);
  ctx.fill();
  const horizon = 0.5 + random() * 0.2;
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = `hsl(${hue + (kind === 1 ? 180 : 60)} ${kind === 2 ? 8 : 20}% ${day * (46 - layer * 13)}%)`;
    const top = horizon + layer * 0.12;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    const phase = random() * 6;
    for (let i = 0; i <= 16; i++) {
      const rough = kind === 0 ? 0.09 * Math.sin(i * 0.7 + phase) : kind === 1 ? 0.008 * Math.sin(i * 2 + phase) : 0;
      const roof = kind === 2 ? random() * 0.2 : 0;
      ctx.lineTo(i / 16, top - rough - roof);
      if (kind === 2) ctx.lineTo((i + 1) / 16, top - roof);
    }
    ctx.lineTo(1, 1);
    ctx.fill();
  }
  ctx.restore();
}

function drawnPack(portrait: Picture): LifePack {
  const total = 480;
  const { canvas, ctx } = canvasOf(PAGE * THUMB, PAGE * THUMB);
  for (let i = 0; i < total; i++) paint(ctx, i, (i % PAGE) * THUMB, Math.floor(i / PAGE) * THUMB, THUMB);
  const average = Array.from({ length: total }, (_, i) => {
    const { data } = ctx.getImageData((i % PAGE) * THUMB, Math.floor(i / PAGE) * THUMB, THUMB, THUMB);
    const sum = [0, 0, 0];
    for (let k = 0; k < data.length; k += 4) for (let c = 0; c < 3; c++) sum[c] += data[k + c];
    return sum.map((s) => (s * 4) / data.length);
  });
  return {
    name: "示例人物",
    sample: true,
    birth: null,
    years: Array.from({ length: 81 }, (_, age) => Array.from({ length: 48 }, (_, k) => ((age * 7) % 10) * 48 + k)),
    average,
    portrait,
    thumbs: [canvas],
    cell: 320,
    async draw(target, photo, x, y, size) {
      paint(target, photo, x, y, size);
    },
  };
}
