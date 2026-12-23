/**
 * A portrait made of a life's photographs.
 *
 * The portrait is cut into square cells, small where the face has detail and
 * large where it is even. Every cell is then given to one photograph of one
 * year, so each year holds a share of the face and only all of them together
 * complete it. Pure functions; randomness comes in as an argument.
 */

export interface Picture {
  width: number;
  height: number;
  /** RGBA, sRGB bytes. */
  data: Uint8ClampedArray;
}

export interface Cell {
  /** Centre and size, in fractions of the picture's height; y points up from its middle. */
  x: number;
  y: number;
  size: number;
  /** Average colour, sRGB 0..1. */
  color: [number, number, number];
}

export const luminance = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** A small seeded generator, so the same archive always makes the same portrait. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], random: () => number) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Cut a picture into about `target` cells, spending them where it varies most. Near-black cells are left out. */
export function cutCells(picture: Picture, target: number, root = 16, smallest = 2, dark = 0.045): Cell[] {
  const { width, height, data } = picture;
  interface Node extends Cell {
    px: number;
    py: number;
    side: number;
    need: number;
  }
  const measure = (px: number, py: number, side: number): Node => {
    let n = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    let square = 0;
    let sum = 0;
    for (let y = py; y < Math.min(py + side, height); y++) {
      for (let x = px; x < Math.min(px + side, width); x++) {
        const i = (y * width + x) * 4;
        const alpha = data[i + 3] / 255;
        const [cr, cg, cb] = [data[i] * alpha, data[i + 1] * alpha, data[i + 2] * alpha];
        const l = luminance(cr, cg, cb);
        r += cr;
        g += cg;
        b += cb;
        sum += l;
        square += l * l;
        n++;
      }
    }
    n = Math.max(1, n);
    const variance = Math.max(0, square / n - (sum / n) ** 2);
    return {
      px,
      py,
      side,
      need: Math.sqrt(variance) * side,
      x: (px + side / 2 - width / 2) / height,
      y: (height / 2 - py - side / 2) / height,
      size: side / height,
      color: [r / n / 255, g / n / 255, b / n / 255],
    };
  };
  const visible = (c: Cell) => luminance(...c.color) > dark;
  let cells: Node[] = [];
  for (let y = 0; y < height; y += root) for (let x = 0; x < width; x += root) cells.push(measure(x, y, root));
  // Split the neediest cells in rounds until the budget is spent.
  for (;;) {
    const shown = cells.filter((c) => visible(c) || c.need > 60);
    const room = Math.floor((target - shown.length) / 3);
    const open = shown.filter((c) => c.side > smallest).sort((a, b) => b.need - a.need);
    const take = Math.min(room, Math.ceil(open.length * 0.2));
    cells = shown;
    if (take < 1) break;
    const split = new Set(open.slice(0, take));
    cells = shown.flatMap((c) => {
      if (!split.has(c)) return [c];
      const h = c.side / 2;
      return [measure(c.px, c.py, h), measure(c.px + h, c.py, h), measure(c.px, c.py + h, h), measure(c.px + h, c.py + h, h)];
    });
  }
  return cells.filter(visible).map(({ x, y, size, color }) => ({ x, y, size, color }));
}

/** One square in the archive: a photograph of one year, and the cell of the portrait it fills. */
export interface Tiles {
  count: number;
  years: number;
  perYear: number;
  year: Uint16Array;
  /** Place within its year's slice, 0..perYear-1. */
  slot: Uint16Array;
  photo: Uint32Array;
  /** Place within its year's photographs, or -1 for a repeat that only fills the slice. */
  order: Int16Array;
  /** x, y, size in fractions of the portrait's height; size 0 for dust around it. */
  cell: Float32Array;
  /** Colour the cell wants, sRGB 0..1. */
  target: Float32Array;
  /** Two stable random values. */
  seed: Float32Array;
}

/**
 * Give every tile of every year a cell. Each year gets an even share, and
 * within a year the photograph closest in colour wins the cell. Tiles left
 * over stand behind others on the same line of sight, or drift as dust.
 */
export function assignTiles(
  cells: Cell[],
  years: number[][],
  average: ArrayLike<number>[],
  perYear: number,
  random = seeded(7),
  dustShare = 0.05,
): Tiles {
  const n = years.length;
  const count = n * perYear;
  const tiles: Tiles = {
    count,
    years: n,
    perYear,
    year: new Uint16Array(count),
    slot: new Uint16Array(count),
    photo: new Uint32Array(count),
    order: new Int16Array(count),
    cell: new Float32Array(count * 3),
    target: new Float32Array(count * 3),
    seed: Float32Array.from({ length: count * 2 }, () => random()),
  };
  const free: number[][] = years.map((photos, year) => {
    const slots = shuffle(Array.from({ length: perYear }, (_, k) => k), random);
    return slots.map((slot, k) => {
      const i = year * perYear + k;
      tiles.year[i] = year;
      tiles.slot[i] = slot;
      tiles.photo[i] = photos.length ? photos[k % photos.length] : 0;
      tiles.order[i] = k < photos.length ? k : -1;
      return i;
    });
  });
  const place = (i: number, cell: Cell) => {
    tiles.cell.set([cell.x, cell.y, cell.size], i * 3);
    tiles.target.set(cell.color, i * 3);
  };
  const filled = free.map((_, year) => year).filter((year) => years[year].length);
  let turn: number[] = [];
  for (const cell of shuffle([...cells], random)) {
    if (!turn.length) turn = shuffle(filled.filter((year) => free[year].length), random);
    const year = turn.pop();
    if (year === undefined) break;
    const bag = free[year];
    let best = 0;
    let score = Infinity;
    for (let k = 0; k < bag.length; k++) {
      const [r, g, b] = Array.from(average[tiles.photo[bag[k]]]);
      const s = Math.abs(r / 255 - cell.color[0]) + Math.abs(g / 255 - cell.color[1]) + Math.abs(b / 255 - cell.color[2]);
      if (s < score) [best, score] = [k, s];
    }
    place(bag.splice(best, 1)[0], cell);
  }
  for (const i of free.flat()) {
    if (years[tiles.year[i]].length && cells.length && random() > dustShare) place(i, cells[Math.floor(random() * cells.length)]);
    else tiles.target.set([0.3, 0.34, 0.42], i * 3);
  }
  return tiles;
}
