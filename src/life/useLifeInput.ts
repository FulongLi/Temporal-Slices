import { useEffect } from "react";
import { clamp } from "../engine/math";
import type { LifeRuntime } from "./runtime";

/** Pixels a press may move and still count as a click: steady pointer, finger. */
const SLOP = { mouse: 5, touch: 10 };
/** Wheel travel, in pixels, that leaves the portrait for the timeline. */
const ENTER_WHEEL = 140;

const onControl = (event: Event) => event.target instanceof Element && event.target.closest("a, button, input") !== null;

/** Pointer, wheel and keyboard. Pointer events cover mouse, touch and pen alike. */
export function useLifeInput(runtime: LifeRuntime, element: HTMLElement | null) {
  useEffect(() => {
    if (!element) return;
    const { store, orbit, gaze, pointer, pose, tiles, pack } = runtime;
    const last = pack.years.length - 1;
    let press: { id: number; x: number; y: number; lastX: number; lastY: number; dragging: boolean } | null = null;
    let wheel = 0;
    let settle = 0;

    const travel = (years: number) => {
      runtime.cursorTarget = clamp(runtime.cursorTarget + years, 0, last);
      store.dispatch({ type: "age", age: runtime.cursorTarget });
    };
    const rest = () => {
      runtime.cursorTarget = store.getState().age;
    };
    const point = (event: PointerEvent) => {
      const r = element.getBoundingClientRect();
      pointer.x = ((event.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = 1 - ((event.clientY - r.top) / r.height) * 2;
      pointer.inside = event.pointerType !== "touch" && !onControl(event);
    };

    const onDown = (event: PointerEvent) => {
      point(event);
      press = null;
      orbit.held = false;
      if (onControl(event) || !event.isPrimary || event.button !== 0) return;
      const { clientX: x, clientY: y } = event;
      press = { id: event.pointerId, x, y, lastX: x, lastY: y, dragging: false };
    };
    const onMove = (event: PointerEvent) => {
      point(event);
      if (!press || press.id !== event.pointerId) return;
      const slop = event.pointerType === "touch" ? SLOP.touch : SLOP.mouse;
      if (!press.dragging && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= slop) return;
      if (!press.dragging) {
        press.dragging = true;
        element.setPointerCapture(event.pointerId);
      }
      const width = element.clientWidth || 1;
      const dx = (event.clientX - press.lastX) / width;
      const dy = (event.clientY - press.lastY) / width;
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      const { mode } = store.getState();
      if (mode === "portrait") {
        orbit.held = true;
        orbit.yaw = clamp(orbit.yaw + dx * 3.4, -1.5, 1.5);
        orbit.pitch = clamp(orbit.pitch - dy * 1.6, -0.5, 0.5);
      } else if (mode === "timeline") travel(-dx * 22);
      else if (mode === "year") {
        gaze.yaw = clamp(gaze.yaw + dx * 1.3, -1, 1);
        gaze.pitch = clamp(gaze.pitch - dy * 0.8, -0.25, 0.25);
      }
    };
    const onUp = (event: PointerEvent) => {
      if (!press || press.id !== event.pointerId) return;
      const dragged = press.dragging;
      press = null;
      orbit.held = false;
      if (dragged) return rest();
      if (pose.intro < 1) return;
      const s = store.getState();
      if (s.mode === "photo") return store.dispatch({ type: "back" });
      const tile = runtime.pick(pointer.x, pointer.y);
      if (tile < 0) return;
      const age = tiles.year[tile];
      if (s.mode === "portrait") store.dispatch({ type: "enter", age });
      else if (s.mode === "timeline") store.dispatch({ type: "open", age });
      else if (age === pose.openAge && tiles.order[tile] >= 0) store.dispatch({ type: "photo", photo: tiles.order[tile] });
    };
    const onCancel = () => {
      press = null;
      orbit.held = false;
      rest();
    };
    const onLeave = () => {
      pointer.inside = false;
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (pose.intro < 1) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const delta = (Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * unit;
      const { mode } = store.getState();
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        wheel = 0;
        rest();
      }, 180);
      if (mode === "portrait") {
        wheel += Math.abs(delta);
        if (wheel > ENTER_WHEEL) store.dispatch({ type: "enter" });
      } else if (mode === "timeline" && pose.time > 0.6) travel(delta * 0.012);
      else if (mode === "year") gaze.yaw = clamp(gaze.yaw - delta * 0.0012, -1, 1);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "Escape" && event.target instanceof Element && event.target.closest("input")) return;
      const s = store.getState();
      const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
      if (step) {
        event.preventDefault();
        if (s.mode === "photo") store.dispatch({ type: "photo", photo: s.photo + step });
        else {
          store.dispatch({ type: "age", age: s.age + step });
          rest();
        }
      } else if (event.key === "Enter" || event.key === " ") {
        if (onControl(event)) return;
        event.preventDefault();
        if (s.mode === "portrait") store.dispatch({ type: "enter" });
        else if (s.mode === "timeline") store.dispatch({ type: "open" });
        else if (s.mode === "year") store.dispatch({ type: "photo", photo: 0 });
      } else if (event.key === "Escape" || event.key === "Backspace") {
        event.preventDefault();
        store.dispatch({ type: "back" });
      }
    };

    element.addEventListener("pointerdown", onDown);
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerup", onUp);
    element.addEventListener("pointercancel", onCancel);
    element.addEventListener("pointerleave", onLeave);
    element.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(settle);
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerup", onUp);
      element.removeEventListener("pointercancel", onCancel);
      element.removeEventListener("pointerleave", onLeave);
      element.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [runtime, element]);
}
