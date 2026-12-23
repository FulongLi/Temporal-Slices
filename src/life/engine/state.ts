/**
 *   PORTRAIT ──▶ TIMELINE ──▶ YEAR ──▶ PHOTO
 *      ◀───────────◀───────────◀──────── back
 */
export type LifeMode = "portrait" | "timeline" | "year" | "photo";

export interface LifeState {
  mode: LifeMode;
  /** The slice at the centre of the timeline, or the one opened. */
  age: number;
  /** Place of the photograph being looked at within its year. */
  photo: number;
  /** Year under the pointer, or null. */
  hover: number | null;
}

export type LifeEvent =
  | { type: "enter"; age?: number }
  | { type: "age"; age: number }
  | { type: "open"; age?: number }
  | { type: "photo"; photo: number }
  | { type: "hover"; age: number | null }
  | { type: "back" };

const BACK: Record<LifeMode, LifeMode> = { portrait: "portrait", timeline: "portrait", year: "timeline", photo: "year" };

/** `photos` holds how many photographs each age has. */
export function reduceLife(state: LifeState, event: LifeEvent, photos: number[]): LifeState {
  const within = (age: number) => Math.min(photos.length - 1, Math.max(0, Math.round(age)));
  switch (event.type) {
    case "enter":
      return state.mode === "portrait" ? { ...state, mode: "timeline", age: within(event.age ?? state.age) } : state;
    case "age": {
      const age = within(event.age);
      if (age === state.age || state.mode === "portrait") return state;
      // Turning to another year leaves the photograph; a year without any cannot stay open.
      const mode = state.mode === "timeline" || !photos[age] ? "timeline" : "year";
      return { ...state, age, mode, photo: 0 };
    }
    case "open": {
      const age = within(event.age ?? state.age);
      if (state.mode !== "timeline") return state;
      return { ...state, age, photo: 0, mode: photos[age] ? "year" : "timeline" };
    }
    case "photo": {
      if (state.mode !== "year" && state.mode !== "photo") return state;
      const count = photos[state.age];
      return { ...state, mode: "photo", photo: ((event.photo % count) + count) % count };
    }
    case "hover":
      return state.hover === event.age ? state : { ...state, hover: event.age };
    case "back":
      return state.mode === "portrait" ? state : { ...state, mode: BACK[state.mode], hover: null };
  }
}

export function createLifeStore(photos: number[], age: number) {
  let state: LifeState = { mode: "portrait", age, photo: 0, hover: null };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(event: LifeEvent) {
      const next = reduceLife(state, event, photos);
      if (next === state) return;
      state = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
export type LifeStore = ReturnType<typeof createLifeStore>;
