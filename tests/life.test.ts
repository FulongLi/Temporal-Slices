import { describe, expect, it } from "vitest";
import {
  createVolumeLayout,
  DEFAULT_VOLUME,
  initialState,
  normalizeDataset,
  reduce,
  sampleSlices,
  sliceLabel,
  stepMoment,
  type TemporalEvent,
  vec3,
} from "../src/engine";
import { cutPeriods, sheetFor } from "../src/life/archive";
import { closingOf, dayTaken, lifeSpan, neighbour } from "../src/life/words";
import { assignTiles, cutCells, type Picture } from "../src/life/engine/mosaic";
import { coverAt, GATHER, pickPortrait, portraitView } from "../src/life/engine/portrait";
import { arrangeRing, createRingBuffers, ECHOES, echoesFor, pickInRing, ringPlace, ringReach, type RingPose } from "../src/life/engine/ring";
import { createRuntime } from "../src/scene/runtime";
import { settleTurn, turnBy, turnPhoto, turnToFront, turnToSide, visitYear } from "../src/life/view";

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
const tiles = assignTiles(cells, years, average, 20, 1.33);

const dataset = normalizeDataset({
  id: "life",
  title: "life",
  aspect: 4 / 3,
  slices: "moments",
  moments: Array.from({ length: 81 }, (_, age) => ({ id: `${age}`, time: age, timeLabel: `${age} 岁` })),
});

describe("a slice for every year", () => {
  const runtime = createRuntime(dataset, { reducedMotion: false, baseUrl: "/", count: 512 });

  it("fills the same block with one slice per moment", () => {
    expect(runtime.layout.count).toBe(81);
    const reference = createVolumeLayout({ aspect: 4 / 3 });
    expect(runtime.layout.depth).toBeCloseTo(reference.depth, 6);
    expect(runtime.unit).toBeCloseTo(511 / 80, 6);
  });

  it("shows each moment alone, in order, and steps one year at a time", () => {
    const sampling = sampleSlices(dataset, 81);
    for (const i of [0, 1, 40, 79, 80]) {
      expect(runtime.momentOf(i)).toBe(i);
      expect(sampling.blend[i] === 0 || sampling.blend[i] === 1 || sampling.a[i] === sampling.b[i]).toBe(true);
      expect(sliceLabel(dataset, sampling, i)).toBe(`${i} 岁`);
    }
    expect(stepMoment(sampling, 40, 1)).toBe(41);
    expect(stepMoment(sampling, 40, -1)).toBe(39);
  });
});

describe("the portrait", () => {
  it("spends cells on detail, keeps to the budget and leaves darkness out", () => {
    expect(cells.length).toBeLessThanOrEqual(60);
    expect(cells.length).toBeGreaterThan(30);
    const smallest = (left: boolean) => cutCells(disc(), 400).filter((c) => c.x < 0 === left).length;
    expect(smallest(true)).toBeGreaterThan(smallest(false) * 1.3);
    for (const c of cells) expect(Math.hypot(c.x, c.y)).toBeLessThan(0.45);
  });

  it("keeps shadows within the figure, so the glass does not shine through", () => {
    const picture = disc();
    const { width, height, data } = picture;
    const [cx, cy] = [width / 2, height / 2];
    for (let y = cy - 4; y < cy + 4; y++) for (let x = cx - 4; x < cx + 4; x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    const shadow = cutCells(picture, 400).filter((c) => Math.abs(c.x) * height < 4 && Math.abs(c.y) * height < 4);
    expect(shadow.length).toBeGreaterThan(0);
  });

  it("gives every cell to one photograph, shared evenly among years that have any", () => {
    expect(tiles.portrait).toBe(cells.length);
    expect(tiles.count).toBe(cells.length + 20);
    const covered = new Set<string>();
    const perYear = [0, 0, 0, 0, 0];
    for (let i = 0; i < tiles.portrait; i++) {
      covered.add(`${tiles.cell[i * 3].toFixed(4)},${tiles.cell[i * 3 + 1].toFixed(4)}`);
      perYear[tiles.year[i]]++;
      expect(years[tiles.year[i]]).toContain(tiles.photo[i]);
    }
    expect(covered.size).toBe(cells.length);
    expect(perYear[3]).toBe(0);
    for (const y of [0, 1, 2, 4]) expect(perYear[y]).toBeGreaterThan(8);
  });

  it("does without photographs when there are none", () => {
    expect(assignTiles(cells, [[], []], [], 20).count).toBe(0);
  });

  it("fits the view and every slice, wide or tall", () => {
    const layout = createVolumeLayout({ count: 81, spacing: (0.032 * 511) / 80, aspect: 4 / 3 });
    const half = (layout.depth * GATHER) / 2;
    for (const aspect of [16 / 9, 1, 390 / 844]) {
      const { eye, height } = portraitView(layout, 34, aspect);
      const seen = 2 * Math.tan((34 * Math.PI) / 360) * eye;
      expect(height).toBeLessThanOrEqual(seen);
      expect(height * 0.8).toBeLessThanOrEqual(seen * aspect + 1e-6);
      // On the farthest slice, lines of sight have spread the most.
      expect((height * (eye + half)) / eye).toBeLessThanOrEqual(layout.sliceHeight);
    }
  });

  const layout = createVolumeLayout({ count: 81, spacing: (0.032 * 511) / 80, aspect: 4 / 3 });
  const view = portraitView(layout, 34, 1.6);

  it("lies whole on the first slice when seen from the side", () => {
    const cover = coverAt(layout, view, 0);
    expect(cover.z).toBeCloseTo(layout.sliceZ(0));
    expect(cover.height).toBeLessThan(layout.sliceHeight);
    expect(cover.height).toBeGreaterThan(layout.sliceHeight * 0.85);
  });

  it("finds the year of the photograph pointed at", () => {
    const cover = coverAt(layout, view, 1);
    const i = 7;
    const eye = vec3(0.3, -0.2, view.eye);
    const to = vec3(tiles.cell[i * 3] * cover.height - eye.x, tiles.cell[i * 3 + 1] * cover.height - eye.y, cover.z - eye.z);
    expect(pickPortrait(tiles, cover, eye, to)).toBe(tiles.year[i]);
    expect(pickPortrait(tiles, cover, eye, vec3(5, 0, -1))).toBeNull();
    expect(pickPortrait(tiles, cover, eye, vec3(0, 0, 1))).toBeNull();
  });
});

describe("words", () => {
  const periods = [[1], [], [], [2, 3], []].map((photos) => ({ photos }));

  it("goes on to the next year that has photographs", () => {
    expect(neighbour(periods, 0, 1)).toBe(3);
    expect(neighbour(periods, 3, -1)).toBe(0);
    expect(neighbour(periods, 3, 1)).toBeNull();
    expect(neighbour(periods, 0, -1)).toBeNull();
  });

  it("says when someone lived and when a photograph was taken, as far as is known", () => {
    expect(lifeSpan({ birth: 1944, death: 2025 })).toBe("1944 – 2025");
    expect(lifeSpan({ birth: 1944 })).toBe("生于 1944");
    expect(lifeSpan({ birth: null })).toBe("");
    expect(dayTaken("1984-09-05")).toBe("1984 年 9 月 5 日");
    expect(dayTaken(null)).toBe("");
    expect(closingOf({})).not.toBe("");
    expect(closingOf({ closing: "再见" })).toBe("再见");
  });

  it("shows few photographs once each, in the middle", () => {
    expect(sheetFor(1)).toEqual({ cols: 1, rows: 1 });
    for (const count of [1, 2, 3]) for (const aspect of [0.5, 1.6]) {
      expect(sheetFor(count).cols * sheetFor(count).rows).toBeLessThanOrEqual(count);
      expect(echoesFor(count)).toBe(0);
      const places = Array.from({ length: count }, (_, i) => ringPlace(i, count, aspect));
      expect(Math.abs(places.reduce((s, p) => s + p.rise, 0) / count)).toBeLessThan(0.03);
    }
  });
});

describe("cutting a life into slices", () => {
  const life = { years: [[1, 2, 3, 4, 5], [], [6]], halves: [2, 0, 1], birth: null };

  it("makes a slice of every year, or two", () => {
    expect(cutPeriods(life, 1).map((p) => [p.title, p.photos.length])).toEqual([["0 岁", 5], ["1 岁", 0], ["2 岁", 1]]);
    const halves = cutPeriods(life, 2);
    expect(halves.map((p) => p.title)).toEqual(["0 岁", "0 岁半", "1 岁", "1 岁半", "2 岁", "2 岁半"]);
    expect(halves[0].photos).toEqual([1, 2]);
    expect(halves[1].photos).toEqual([3, 4, 5]);
    expect(halves.flatMap((p) => p.photos)).toEqual(life.years.flat());
  });

  it("names calendar years, and splits evenly without dates", () => {
    const dated = cutPeriods({ ...life, halves: undefined, birth: 1944 }, 2);
    expect(dated[1]).toMatchObject({ title: "1944 下半年", photos: [4, 5] });
  });

  it("tiles a slice without repeating photographs", () => {
    for (const count of [6, 9, 14, 24, 48, 96, 300]) {
      const { cols, rows } = sheetFor(count);
      expect(cols * rows).toBeLessThanOrEqual(count);
    }
    expect(sheetFor(9).cols).toBeLessThan(sheetFor(96).cols);
  });
});

describe("inside a year", () => {
  const COUNT = 48;
  const pose = (over: Partial<RingPose> = {}): RingPose => ({
    open: 1,
    shown: 1,
    select: 0,
    photo: -1,
    hover: -1,
    look: { yaw: 0, pitch: 0 },
    clock: 0,
    aspect: 1.6,
    fov: 34,
    rest: 2.95,
    slice: { z: -2.06, width: 2.4, height: 1.8, cols: 8, rows: 6 },
    ...over,
  });
  const at = (over: Partial<RingPose> = {}) => {
    const out = createRingBuffers(COUNT + ECHOES);
    arrangeRing(COUNT, pose(over), out);
    return out;
  };

  it("begins as the slice just passed through", () => {
    const out = at({ open: 0 });
    for (const [i, x, y] of [[0, -1.05, 0.75], [47, 1.05, -0.75]]) {
      expect(out.place[i * 4]).toBeCloseTo(x);
      expect(out.place[i * 4 + 1]).toBeCloseTo(y);
      expect(out.place[i * 4 + 2]).toBeCloseTo(-2.06);
      expect(out.place[i * 4 + 3]).toBeCloseTo(0.3);
    }
  });

  it("surrounds the observer with every photograph", () => {
    const out = at();
    for (let i = 0; i < COUNT; i++) {
      const [x, y, z] = out.place.subarray(i * 4, i * 4 + 3);
      const away = Math.hypot(x, y, z + 2.95);
      expect(away).toBeGreaterThan(11);
      expect(away).toBeLessThan(15);
    }
  });

  it("asks one to look further round the more photographs there are, and stands few larger", () => {
    expect(ringReach(96)).toBeGreaterThan(ringReach(48));
    const few = createRingBuffers(6 + ECHOES);
    arrangeRing(6, pose(), few);
    expect(few.place[3]).toBeGreaterThan(at().place[3] * 1.5);
  });

  it("holds a chosen photograph up in front of the others", () => {
    const out = at({ photo: 5, select: 1 });
    expect(pickInRing(COUNT, out, -2.95, out.place[20] / 6.4, 0)).toBe(5);
    expect(out.look[5 * 4 + 2]).toBeCloseTo(1);
    expect(out.look[6 * 4 + 2]).toBeLessThan(0.2);
  });

  it("points at what is seen, wherever the observer looks", () => {
    const out = at({ look: { yaw: 0.5, pitch: 0.1 } });
    const [x, y, z] = out.place.subarray(80, 83);
    expect(pickInRing(COUNT, out, -2.95, x / (-2.95 - z), y / (-2.95 - z))).not.toBeNull();
    expect(pickInRing(COUNT, out, -2.95, 0, 3)).toBeNull();
  });
});

describe("moving through a life", () => {
  const periods = Array.from({ length: 81 }, () => ({ photos: [1, 2, 3] }));
  const life = { periods } as unknown as NonNullable<Parameters<typeof createRuntime>[1]["life"]>;
  const make = () => createRuntime(dataset, { reducedMotion: false, baseUrl: "/", life });
  const run = (...events: TemporalEvent[]) => events.reduce(reduce, initialState());

  it("goes in step by step and back out the same way", () => {
    const holding = run({ type: "select", index: 40 }, { type: "enter" }, { type: "entered" }, { type: "photo", index: 2 });
    expect(holding).toMatchObject({ mode: "inside", focus: 40, photo: 2 });
    const back = reduce(holding, { type: "escape" });
    expect(back).toMatchObject({ mode: "inside", photo: null });
    expect(reduce(back, { type: "escape" }).mode).toBe("exiting");
    expect([{ type: "escape" }, { type: "exited" }, { type: "escape" }].reduce((s, e) => reduce(s, e as TemporalEvent), back).mode).toBe("observe");
  });

  it("holds photographs only inside", () => {
    expect(run({ type: "select", index: 3 }, { type: "photo", index: 1 }).photo).toBeNull();
    expect(run({ type: "visit", index: 3 }).focus).toBeNull();
  });

  it("wraps through photographs, and stops at the first and last year", () => {
    const runtime = make();
    const s = runtime.store;
    for (const e of [{ type: "select", index: 79 }, { type: "enter" }, { type: "entered" }, { type: "photo", index: 0 }] as TemporalEvent[]) s.dispatch(e);
    turnPhoto(runtime, -1);
    expect(s.getState().photo).toBe(2);
    visitYear(runtime, 1);
    expect(s.getState()).toMatchObject({ focus: 80, photo: null });
    visitYear(runtime, 1);
    expect(s.getState().focus).toBe(80);
    expect(runtime.navigation.present).toBe(80);
  });

  it("turns to the portrait, settles there when let go nearby, and turns back", () => {
    const runtime = make();
    const yaw = () => DEFAULT_VOLUME.view.yaw + runtime.orbit.yaw;
    turnToFront(runtime);
    expect(yaw()).toBeCloseTo(0);
    turnToSide(runtime);
    turnBy(runtime, -0.45, 0);
    settleTurn(runtime);
    expect(yaw()).toBeCloseTo(0);
    turnBy(runtime, 0.6, 0);
    settleTurn(runtime);
    expect(yaw()).toBeCloseTo(0.6);
    turnBy(runtime, -99, -99);
    expect(yaw()).toBeCloseTo(-0.75);
  });
});
