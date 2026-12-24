import type { Slicing } from "./archive";

const KEY = "temporal-slices:slicing";

/** The slicing this visitor chose last; a year to a slice at first. */
export function readSlicing(): Slicing {
  try {
    return localStorage.getItem(KEY) === "2" ? 2 : 1;
  } catch {
    return 1;
  }
}

export function rememberSlicing(slicing: Slicing) {
  try {
    localStorage.setItem(KEY, String(slicing));
  } catch {
    // Storage may be turned off; the choice then lasts for this visit.
  }
}
