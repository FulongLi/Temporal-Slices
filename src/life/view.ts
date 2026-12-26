import { clamp, DEFAULT_VOLUME } from "../engine";
import type { TemporalRuntime } from "../scene/runtime";
import { FACE_REACH } from "./engine/portrait";
import { ringReach } from "./engine/ring";
import { neighbour } from "./words";

const { yaw: REST_YAW, pitch: REST_PITCH } = DEFAULT_VOLUME.view;
/** How far the view may turn, from well past the front to further along the side. */
const TURN = { min: -REST_YAW - 0.75, max: 0.62, up: 0.32, down: -REST_PITCH };

/** Turn the block round to its front, where it makes the portrait. */
export function turnToFront({ orbit }: TemporalRuntime) {
  orbit.yaw = -REST_YAW;
  orbit.pitch = -REST_PITCH;
  orbit.zoom = 1;
}

/** Turn it back to its side, where the years lie one behind another. */
export function turnToSide({ orbit }: TemporalRuntime) {
  orbit.yaw = orbit.pitch = 0;
  orbit.zoom = 1;
}

export function turnBy({ orbit }: TemporalRuntime, yaw: number, pitch: number) {
  orbit.yaw = clamp(orbit.yaw + yaw, TURN.min, TURN.max);
  orbit.pitch = clamp(orbit.pitch + pitch, TURN.down, TURN.up);
}

/** Let go near the front, and it settles there. */
export function settleTurn(runtime: TemporalRuntime) {
  if (Math.abs(REST_YAW + runtime.orbit.yaw) < FACE_REACH) turnToFront(runtime);
}

/** Look around inside a year. */
export function gazeBy({ gaze, store, life }: TemporalRuntime, yaw: number, pitch: number) {
  const reach = ringReach(life?.periods[store.getState().focus ?? 0]?.photos.length ?? 0);
  gaze.yaw = clamp(gaze.yaw + yaw, -reach, reach);
  gaze.pitch = clamp(gaze.pitch + pitch, -0.35, 0.35);
}

/** Go to the slice before or after that has photographs, from inside one. */
export function visitYear({ store, navigation, life }: TemporalRuntime, step: number) {
  const { focus } = store.getState();
  if (focus === null || !life) return;
  const index = neighbour(life.periods, focus, step);
  if (index === null) return;
  // The glass outside keeps up, so leaving comes out of the right slice.
  navigation.jump(index);
  store.dispatch({ type: "visit", index });
}

/** Hold up the photograph before or after the one in hand. */
export function turnPhoto({ store, life }: TemporalRuntime, step: number) {
  const { focus, photo } = store.getState();
  if (focus === null || photo === null || !life) return;
  const count = life.periods[focus].photos.length;
  store.dispatch({ type: "photo", index: (photo + step + count) % count });
}
