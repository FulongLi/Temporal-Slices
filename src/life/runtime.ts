import { createContext, useContext, useSyncExternalStore } from "react";
import { clamp, damp, Spring } from "../engine/math";
import { arrange, createBuffers, pickTile, type LifePose, type TileBuffers } from "./engine/layout";
import { assignTiles, cutCells, type Tiles } from "./engine/mosaic";
import { createLifeStore, type LifeState, type LifeStore } from "./engine/state";
import type { LifePack } from "./pack";

/** Tiles in one slice. Years with fewer photographs repeat them. */
const PER_YEAR = 96;
/** Seconds each passage takes. */
const SECONDS = { intro: 5, time: 2.6, open: 2.2, select: 0.8 };

/** Everything that changes every frame, outside React. */
export interface LifeRuntime {
  pack: LifePack;
  store: LifeStore;
  tiles: Tiles;
  buffers: TileBuffers;
  pose: LifePose;
  /** Where input wants the centre of the timeline; it follows with weight. */
  cursorTarget: number;
  /** Turns wanted by dragging. */
  orbit: { yaw: number; pitch: number; held: boolean };
  gaze: { yaw: number; pitch: number };
  pointer: { x: number; y: number; inside: boolean };
  update(dt: number, aspect: number): void;
  /** Tile under a point in normalised device coordinates, or -1. */
  pick(x: number, y: number): number;
}

export function createLifeRuntime(pack: LifePack, still: boolean): LifeRuntime {
  const cells = cutCells(pack.portrait, Math.round(pack.years.length * PER_YEAR * 0.84));
  const tiles = assignTiles(cells, pack.years, pack.average, PER_YEAR);
  const store = createLifeStore(
    pack.years.map((y) => y.length),
    Math.floor(pack.years.length / 2),
  );
  const cursor = new Spring(store.getState().age, 7, 1);
  const pose: LifePose = {
    aspect: 1.6,
    clock: 0,
    intro: still ? 1 : 0,
    time: 0,
    open: 0,
    select: 0,
    cursor: cursor.value,
    yaw: 0,
    pitch: 0,
    look: 0,
    lookUp: 0,
    openAge: store.getState().age,
    photo: 0,
    hoverPhoto: -1,
    light: new Float32Array(pack.years.length),
    still,
  };
  const step = (value: number, goal: number, seconds: number, dt: number) =>
    clamp(value + (Math.sign(goal - value) * dt) / (still ? 0.25 : seconds), Math.min(value, goal), Math.max(value, goal));

  const runtime: LifeRuntime = {
    pack,
    store,
    tiles,
    buffers: createBuffers(tiles.count),
    pose,
    cursorTarget: cursor.value,
    orbit: { yaw: 0, pitch: 0, held: false },
    gaze: { yaw: 0, pitch: 0 },
    pointer: { x: 0, y: 0, inside: false },
    update(rawDt, aspect) {
      const dt = Math.min(rawDt, 0.1);
      const s = store.getState();
      pose.aspect = aspect;
      pose.clock += dt;
      pose.intro = step(pose.intro, 1, SECONDS.intro, dt);
      pose.time = step(pose.time, s.mode === "portrait" ? 0 : 1, SECONDS.time, dt);

      // Another photograph, or another year, waits until the last one has gone back.
      const wantPhoto = s.mode === "photo" && s.age === pose.openAge;
      if (pose.select === 0 && wantPhoto) pose.photo = s.photo;
      pose.select = step(pose.select, wantPhoto && pose.photo === s.photo ? 1 : 0, SECONDS.select, dt);
      const inYear = s.mode === "year" || s.mode === "photo";
      if (pose.open === 0 && inYear && pose.openAge !== s.age) {
        pose.openAge = s.age;
        runtime.gaze.yaw = runtime.gaze.pitch = pose.look = pose.lookUp = 0;
      }
      const wantOpen = inYear && pose.openAge === s.age && pose.time > 0.75;
      if (pose.select === 0 || wantOpen) pose.open = step(pose.open, wantOpen ? 1 : 0, SECONDS.open, dt);

      if (s.mode !== "timeline") runtime.cursorTarget = s.age;
      pose.cursor = still ? runtime.cursorTarget : cursor.update(runtime.cursorTarget, dt);
      if (still) cursor.settle(runtime.cursorTarget);

      // Let go, and the portrait turns back until the face is whole again.
      const { orbit, gaze, pointer } = runtime;
      if (!orbit.held) {
        orbit.yaw = damp(orbit.yaw, 0, 1.1, dt);
        orbit.pitch = damp(orbit.pitch, 0, 1.1, dt);
      }
      const leanX = pointer.inside && !still ? pointer.x : 0;
      const leanY = pointer.inside && !still ? pointer.y : 0;
      const sway = still ? 0 : 0.008 * Math.sin(pose.clock * 0.4);
      const arrive = 1 - pose.intro;
      pose.yaw = damp(pose.yaw, orbit.yaw + leanX * 0.035 + sway + arrive * 0.5, 5, dt);
      pose.pitch = damp(pose.pitch, orbit.pitch - leanY * 0.03, 5, dt);
      pose.look = damp(pose.look, gaze.yaw - leanX * 0.1, 5, dt);
      pose.lookUp = damp(pose.lookUp, gaze.pitch - leanY * 0.04, 5, dt);

      arrange(tiles, pose, runtime.buffers);

      const settled = pose.intro === 1;
      const tile = settled && pointer.inside && !orbit.held ? runtime.pick(pointer.x, pointer.y) : -1;
      pose.hoverPhoto = s.mode === "year" && tile >= 0 && tiles.year[tile] === pose.openAge ? tiles.order[tile] : -1;
      const hover = tile >= 0 && (s.mode === "portrait" || s.mode === "timeline") ? tiles.year[tile] : null;
      store.dispatch({ type: "hover", age: hover });
      for (let y = 0; y < pose.light.length; y++) pose.light[y] = damp(pose.light[y], y === hover ? 1 : 0, 9, dt);
    },
    pick: (x, y) => pickTile(runtime.buffers, tiles.count, x, y, pose.aspect),
  };
  return runtime;
}

export const LifeContext = createContext<LifeRuntime | null>(null);

export function useLife() {
  const runtime = useContext(LifeContext);
  if (!runtime) throw new Error("useLife must be used inside a LifeContext provider.");
  return runtime;
}

export function useLifeState<T>(select: (state: LifeState) => T): T {
  const { store } = useLife();
  return useSyncExternalStore(store.subscribe, () => select(store.getState()));
}
