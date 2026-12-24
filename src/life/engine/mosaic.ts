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

/** Cut a picture into about `target` cells, spending them where it varies most. Black around the figure is left out; shadows within it are kept. */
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
  // How far the figure reaches in every row and column.
  const rows = Array.from({ length: height }, () => [width, -1]);
  const cols = Array.from({ length: width }, () => [height, -1]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if ((luminance(data[i], data[i + 1], data[i + 2]) * data[i + 3]) / 65025 <= dark) continue;
      rows[y] = [Math.min(rows[y][0], x), x];
      cols[x] = [Math.min(cols[x][0], y), y];
    }
  }
  const within = ({ px, py, side }: Node) => {
    const x = Math.min(px + side / 2, width - 1);
    const y = Math.min(py + side / 2, height - 1);
    return x > rows[y][0] && x < rows[y][1] && y > cols[x][0] && y < cols[x][1];
  };
  const visible = (c: Node) => luminance(...c.color) > dark || within(c);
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

/** The photographs embedded in the block: first those that form the portrait, then loose ones around it. */
export interface Tiles {
  count: number;
  /** How many of them form the portrait. */
  portrait: number;
  year: Uint16Array;
  photo: Uint32Array;
  /** x, y, size in fractions of the portrait's height. */
  cell: Float32Array;
  /** Colour the cell wants, sRGB 0..1. */
  target: Float32Array;
}

/** The index of the photograph closest to a colour, favouring those used least. */
function closest(photos: number[], average: ArrayLike<number>[], color: ArrayLike<number>, used: number[]) {
  let best = 0;
  let score = Infinity;
  for (let k = 0; k < photos.length; k++) {
    const a = average[photos[k]];
    const off = Math.abs(a[0] / 255 - color[0]) + Math.abs(a[1] / 255 - color[1]) + Math.abs(a[2] / 255 - color[2]);
    const s = off + used[k] * 0.25;
    if (s < score) [best, score] = [k, s];
  }
  return best;
}

/**
 * Give every cell of the portrait to one photograph. Years with photographs
 * take turns, so each holds an even, scattered share; within its year the
 * photograph closest in colour is chosen, favouring those used least.
 * `loose` more drift outside the portrait, across a slice `width` wide.
 */
export function assignTiles(
  cells: Cell[],
  years: number[][],
  average: ArrayLike<number>[],
  loose = 0,
  width = 1.5,
  random = seeded(7),
): Tiles {
  const filled = years.map((_, year) => year).filter((year) => years[year].length);
  const portrait = filled.length ? cells.length : 0;
  const count = filled.length ? portrait + loose : 0;
  const tiles: Tiles = {
    count,
    portrait,
    year: new Uint16Array(count),
    photo: new Uint32Array(count),
    cell: new Float32Array(count * 3),
    target: new Float32Array(count * 3),
  };
  const used = years.map((photos) => photos.map(() => 0));
  let turn: number[] = [];
  const next = () => {
    if (!turn.length) turn = shuffle([...filled], random);
    return turn.pop()!;
  };
  shuffle([...cells], random)
    .slice(0, portrait)
    .forEach((cell, i) => {
      const year = next();
      const best = closest(years[year], average, cell.color, used[year]);
      used[year][best]++;
      tiles.year[i] = year;
      tiles.photo[i] = years[year][best];
      tiles.cell.set([cell.x, cell.y, cell.size], i * 3);
      tiles.target.set(cell.color, i * 3);
    });
  for (let i = portrait; i < count; i++) {
    const year = next();
    const photo = years[year][Math.floor(random() * years[year].length)];
    const side = random() < 0.5 ? -1 : 1;
    tiles.year[i] = year;
    tiles.photo[i] = photo;
    tiles.cell.set([side * (0.26 + Math.max(0, width / 2 - 0.29) * random() ** 1.3), (random() - 0.5) * 0.96, 0.012 + random() ** 3 * 0.03], i * 3);
    tiles.target.set([average[photo][0] / 255, average[photo][1] / 255, average[photo][2] / 255], i * 3);
  }
  return tiles;
}
