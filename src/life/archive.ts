import { normalizeDataset, type TemporalDataset, type TemporalLayout, type Vec3 } from "../engine";
import type { MomentPainter } from "../volume/TemporalVolumeTextures";
import { assignTiles, closest, cutCells, seeded, type Tiles } from "./engine/mosaic";
import { fitTiles, pickPortrait, type Stand } from "./engine/portrait";
import { PAGE, THUMB, type LifePack } from "./pack";

/** Width of a slice over its height. */
const ASPECT = 4 / 3;
/** Ways to tile a slice, by how many photographs they hold. */
const SHEETS = [
  { cols: 3, rows: 2 },
  { cols: 4, rows: 3 },
  { cols: 5, rows: 4 },
  { cols: 7, rows: 5 },
  { cols: 8, rows: 6 },
  { cols: 10, rows: 7 },
  { cols: 12, rows: 9 },
];
/** Photographs that make the portrait, and loose ones in the glass around it. */
const PORTRAIT_TILES = 6400;
const LOOSE_TILES = 500;

/** The tiling `count` photographs fill without repeats: few stand large, many small. */
export const sheetFor = (count: number) => [...SHEETS].reverse().find(({ cols, rows }) => cols * rows <= count) ?? SHEETS[0];

/** Slices to a year. */
export type Slicing = 1 | 2;

/** The stretch of life one slice holds. */
export interface Period {
  age: number;
  /** "40 岁", "40 岁半"; or the calendar year when the year of birth is known. */
  title: string;
  photos: number[];
}

/** A person's life as the volume holds it: one slice per year or half-year, made of its photographs. */
export interface LifeArchive {
  pack: LifePack;
  slicing: Slicing;
  periods: Period[];
  dataset: TemporalDataset;
  tiles: Tiles;
  /** Where the portrait stands now; set as the view changes. */
  stand: Stand | null;
  /** Paint a period as one slice. */
  paint: MomentPainter;
  /** Bring the portrait's photographs into slices the observer sees them through. */
  fit(layout: TemporalLayout, front: number, from: number): boolean;
  pickPortrait(origin: Vec3, dir: Vec3): number | null;
}

/** Cut a life into periods. */
export function cutPeriods({ years, halves, birth }: Pick<LifePack, "years" | "halves" | "birth">, slicing: Slicing): Period[] {
  return years.flatMap((photos, age) => {
    const year = birth === null ? `${age} 岁` : `${birth + age}`;
    if (slicing === 1) return [{ age, title: year, photos }];
    // Photographs are in the order they were taken.
    const middle = halves?.[age] ?? Math.ceil(photos.length / 2);
    const names = birth === null ? [year, `${year}半`] : [`${year} 上半年`, `${year} 下半年`];
    return [photos.slice(0, middle), photos.slice(middle)].map((half, k) => ({ age, title: names[k], photos: half }));
  });
}

export function createLifeArchive(pack: LifePack, slicing: Slicing = 1): LifeArchive {
  const periods = cutPeriods(pack, slicing);
  const photos = periods.map((p) => p.photos);
  const random = seeded(11);
  const tiles = assignTiles(cutCells(pack.portrait, PORTRAIT_TILES), photos, pack.average, LOOSE_TILES, ASPECT);
  const archive: LifeArchive = {
    pack,
    slicing,
    periods,
    dataset: normalizeDataset({
      id: `life-${slicing}`,
      title: pack.name,
      aspect: ASPECT,
      slices: "moments",
      moments: periods.map((p, i) => ({ id: `period-${i}`, time: i / slicing, timeLabel: p.title })),
    }),
    tiles,
    stand: null,
    async paint(index, width, height) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#05070b";
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      const own = photos[index];
      if (!own.length) return canvas;
      const { cols, rows } = sheetFor(own.length);
      const w = width / cols;
      const h = height / rows;
      const size = Math.min(w, h) * 0.97;
      const cells = Array.from({ length: cols * rows }, (_, k) => ({
        photo: own[k % own.length],
        x: (k % cols) * w + (w - size) / 2,
        y: Math.floor(k / cols) * h + (h - size) / 2,
      }));
      // In the block a slice is small and soft; only one drawn out deserves the full photographs.
      if (width <= 512) {
        for (const { photo, x, y } of cells) {
          const k = photo % (PAGE * PAGE);
          const page = pack.thumbs[Math.floor(photo / (PAGE * PAGE))];
          ctx.drawImage(page, (k % PAGE) * THUMB, Math.floor(k / PAGE) * THUMB, THUMB, THUMB, x, y, size, size);
        }
      } else await Promise.all(cells.map(({ photo, x, y }) => pack.draw(ctx, photo, x, y, size)));
      return canvas;
    },
    fit(layout, front, from) {
      if (!archive.stand || !tiles.count) return false;
      return fitTiles(tiles, layout, archive.stand, {
        front,
        from,
        filled: (slice) => photos[slice].length > 0,
        choose: (slice, i) => photos[slice][closest(photos[slice], pack.average, tiles.target.subarray(i * 3, i * 3 + 3), undefined, random)],
        random,
      });
    },
    pickPortrait: (origin, dir) => (archive.stand ? pickPortrait(tiles, archive.stand, origin, dir) : null),
  };
  return archive;
}
