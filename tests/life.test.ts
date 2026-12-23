import { describe, expect, it } from "vitest";
import { arrange, createBuffers, EYE, pickTile, slicePlace, type LifePose } from "../src/life/engine/layout";
import { assignTiles, cutCells, type Picture } from "../src/life/engine/mosaic";
import { reduceLife, type LifeState } from "../src/life/engine/state";

/** A bright, detailed disc on black. */
function disc(width = 128, height = 160): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside = Math.hypot(x - width / 2, y - height / 2) < 50;
      const v = inside ? (x < width / 2 ? 120 + ((x * 31 + y * 17) % 100) : 180) : 0;
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const years = Array.from({ length: 5 }, (_, y) => (y === 3 ? [] : Array.from({ length: 10 }, (_, k) => y * 10 + k)));
const average = Array.from({ length: 50 }, (_, i) => [i * 5, i * 5, i * 5]);
const cells = cutCells(disc(), 60);
const tiles = assignTiles(cells, years, average, 24);
const pose = (over: Partial<LifePose> = {}): LifePose => ({
  aspect: 1.6,
  clock: 0,
  intro: 1,
  time: 0,
  open: 0,
  select: 0,
  cursor: 2,
  yaw: 0,
  pitch: 0,
  look: 0,
  lookUp: 0,
  openAge: 2,
  photo: 0,
  hoverPhoto: -1,
  light: new Float32Array(5),
  still: true,
  ...over,
});
const at = (over: Partial<LifePose>) => {
  const out = createBuffers(tiles.count);
  arrange(tiles, pose(over), out);
  return out;
};

describe("the portrait", () => {
  it("spends cells on detail, keeps to the budget and leaves darkness out", () => {
    expect(cells.length).toBeLessThanOrEqual(60);
    expect(cells.length).toBeGreaterThan(30);
    const side = (left: boolean) => cells.filter((c) => c.x < 0 === left).length;
    expect(side(true)).toBeGreaterThanOrEqual(side(false));
    const smallest = (left: boolean) => cutCells(disc(), 400).filter((c) => c.x < 0 === left).length;
    expect(smallest(true)).toBeGreaterThan(smallest(false) * 1.3);
    for (const c of cells) expect(Math.hypot(c.x, c.y)).toBeLessThan(0.45);
  });

  it("gives every cell to a photograph, shared evenly among years that have any", () => {
    const covered = new Set<string>();
    const perYear = [0, 0, 0, 0, 0];
    for (let i = 0; i < tiles.count; i++) {
      if (tiles.cell[i * 3 + 2] === 0) continue;
      covered.add(`${tiles.cell[i * 3].toFixed(4)},${tiles.cell[i * 3 + 1].toFixed(4)}`);
      perYear[tiles.year[i]]++;
    }
    expect(covered.size).toBe(cells.length);
    expect(perYear[3]).toBe(0);
    for (const y of [0, 1, 2, 4]) expect(perYear[y]).toBeGreaterThan(8);
  });

  it("shows each of a year's photographs once and marks the rest as repeats", () => {
    const orders = Array.from(tiles.order.slice(0, 24)).filter((o) => o >= 0);
    expect(orders.sort((a, b) => a - b)).toEqual(Array.from({ length: 10 }, (_, k) => k));
  });

  it("lines every layer up from the front, whatever its depth", () => {
    const out = at({});
    for (let i = 0; i < tiles.count; i++) {
      if (tiles.cell[i * 3 + 2] === 0) continue;
      const s = EYE / (EYE - out.place[i * 4 + 2]);
      expect((out.place[i * 4] * s) / (tiles.cell[i * 3] * 11.4)).toBeCloseTo(1, 3);
    }
  });
});

describe("the timeline and an opened year", () => {
  it("turns the present slice to the observer and mirrors its neighbours", () => {
    expect(slicePlace(0, 1.6)).toMatchObject({ x: 0, yaw: -0 });
    const [l, r] = [slicePlace(-3, 1.6), slicePlace(3, 1.6)];
    expect(l.x).toBeCloseTo(-r.x);
    expect(l.yaw).toBeCloseTo(-r.yaw);
    expect(slicePlace(9, 1.6).x).toBeGreaterThan(r.x);
  });

  it("points at the present slice from the middle of the view", () => {
    const out = at({ time: 1 });
    const hit = pickTile(out, tiles.count, 0.02, 0.15, 1.6);
    expect(tiles.year[hit]).toBe(2);
  });

  it("surrounds the observer with the opened year and clears the others", () => {
    const out = at({ time: 1, open: 1 });
    for (let i = 0; i < tiles.count; i++) {
      if (tiles.year[i] !== 2) expect(out.look[i * 2]).toBeCloseTo(0, 5);
      else if (tiles.order[i] >= 0) {
        const [x, y, z] = [out.place[i * 4], out.place[i * 4 + 1], out.place[i * 4 + 2] - EYE];
        expect(Math.hypot(x, y, z)).toBeGreaterThan(10);
        expect(Math.hypot(x, y, z)).toBeLessThan(14);
      }
    }
  });
});

describe("moving between them", () => {
  const photos = years.map((y) => y.length);
  const run = (state: LifeState, ...events: Parameters<typeof reduceLife>[1][]) => events.reduce((s, e) => reduceLife(s, e, photos), state);
  const start: LifeState = { mode: "portrait", age: 2, photo: 0, hover: null };

  it("goes in step by step and back out the same way", () => {
    const inside = run(start, { type: "enter" }, { type: "open", age: 1 }, { type: "photo", photo: 4 });
    expect(inside).toMatchObject({ mode: "photo", age: 1, photo: 4 });
    expect(run(inside, { type: "back" }).mode).toBe("year");
    expect(run(inside, { type: "back" }, { type: "back" }).mode).toBe("timeline");
    expect(run(inside, { type: "back" }, { type: "back" }, { type: "back" }, { type: "back" }).mode).toBe("portrait");
  });

  it("wraps through a year's photographs and cannot open an empty year", () => {
    const open = run(start, { type: "enter" }, { type: "open" });
    expect(run(open, { type: "photo", photo: -1 }).photo).toBe(9);
    expect(run(start, { type: "enter" }, { type: "open", age: 3 }).mode).toBe("timeline");
    expect(run(open, { type: "age", age: 3 })).toMatchObject({ mode: "timeline", age: 3 });
    expect(run(open, { type: "age", age: 99 })).toMatchObject({ mode: "year", age: 4 });
  });
});
