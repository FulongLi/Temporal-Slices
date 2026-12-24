import { normalizeDataset, type TemporalDataset, type TemporalLayout, type Vec3 } from "../engine";
import type { MomentPainter } from "../volume/TemporalVolumeTextures";
import { assignTiles, cutCells, type Tiles } from "./engine/mosaic";
import { pickPortrait } from "./engine/portrait";
import { PAGE, THUMB, type LifePack } from "./pack";

/** Photographs across and down one slice. */
export const SHEET = { cols: 8, rows: 6 };
/** Photographs that make the portrait, and loose ones in the glass around it. */
const PORTRAIT_TILES = 6400;
const LOOSE_TILES = 500;

/** A person's life as the volume holds it: one slice per year, made of that year's photographs. */
export interface LifeArchive {
  pack: LifePack;
  dataset: TemporalDataset;
  tiles: Tiles;
  /** Height of the portrait at the centre of the block; set as the view changes. */
  portraitHeight: number;
  /** Paint a year as one slice. */
  paint: MomentPainter;
  pickPortrait(layout: TemporalLayout, origin: Vec3, dir: Vec3): number | null;
  /** "40 岁", or the calendar year when the year of birth is known. */
  title(age: number): string;
}

export function createLifeArchive(pack: LifePack): LifeArchive {
  const title = (age: number) => (pack.birth === null ? `${age} 岁` : `${pack.birth + age}`);
  const aspect = SHEET.cols / SHEET.rows;
  const archive: LifeArchive = {
    pack,
    dataset: normalizeDataset({
      id: "life",
      title: pack.name,
      aspect,
      slices: "moments",
      moments: pack.years.map((_, age) => ({ id: `age-${age}`, time: age, timeLabel: title(age) })),
    }),
    tiles: assignTiles(cutCells(pack.portrait, PORTRAIT_TILES), pack.years, pack.average, LOOSE_TILES, aspect),
    portraitHeight: 1,
    async paint(age, width, height) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#05070b";
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      const photos = pack.years[age];
      if (!photos.length) return canvas;
      const w = width / SHEET.cols;
      const h = height / SHEET.rows;
      const gap = w * 0.03;
      const size = Math.min(w, h) - gap;
      const cells = Array.from({ length: SHEET.cols * SHEET.rows }, (_, k) => ({
        // Years with few photographs repeat them, so every slice is full.
        photo: photos[k % photos.length],
        x: (k % SHEET.cols) * w + gap / 2,
        y: Math.floor(k / SHEET.cols) * h + gap / 2,
      }));
      if (size <= THUMB * 1.2) {
        for (const { photo, x, y } of cells) {
          const k = photo % (PAGE * PAGE);
          const page = pack.thumbs[Math.floor(photo / (PAGE * PAGE))];
          ctx.drawImage(page, (k % PAGE) * THUMB, Math.floor(k / PAGE) * THUMB, THUMB, THUMB, x, y, size, size);
        }
      } else await Promise.all(cells.map(({ photo, x, y }) => pack.draw(ctx, photo, x, y, size)));
      return canvas;
    },
    pickPortrait: (_, origin, dir) => pickPortrait(archive.tiles, archive.portraitHeight, origin, dir),
    title,
  };
  return archive;
}
