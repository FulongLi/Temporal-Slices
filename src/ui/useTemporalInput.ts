import { useEffect } from "react";
import { clamp, stepMoment } from "../engine";
import { gazeBy, settleTurn, turnBy, turnPhoto, turnToSide, visitYear } from "../life/view";
import type { TemporalRuntime } from "../scene/runtime";

/** How far drag and pinch may lean the view away from its resting pose. */
const ORBIT_LIMIT = { yaw: 0.55, pitchUp: 0.32, pitchDown: 0.16, zoomIn: 0.5, zoomOut: 1.3 };
/** Pixels a press may move and still count as a click. */
const CLICK_SLOP = 5;
/** The same for a finger, which is less steady; beyond it a touch travels. */
const TOUCH_SLOP = 10;

/** Buttons and links in the HUD handle their own input. */
const onButton = (event: Event) => event.target instanceof Element && event.target.closest("button, a") !== null;

/**
 * Wheel / trackpad, pointer, keyboard and touch input. Everything is
 * translated into navigation moves, view adjustments or state-machine
 * events; nothing here touches 3D.
 *
 *   wheel           travel through time (pinch: come closer / step back)
 *   drag            lean the view to inspect the block's sides
 *   click           draw the slice under the pointer out of the block
 *   double-click    enter it
 *   touch           drag to travel, tap to draw a slice out (the HUD adds
 *                   buttons to enter and leave)
 *
 * A person's archive also turns all the way round to its front, where it is
 * their portrait (on touch, by dragging sideways); and inside a year one can
 * look around, hold up a photograph and go on to the next year.
 */
export function useTemporalInput(runtime: TemporalRuntime, element: HTMLElement | null) {
  useEffect(() => {
    if (!element) return;
    const { store, navigation, orbit, sampling, life } = runtime;
    const browsing = () => {
      const mode = store.getState().mode;
      return mode === "observe" || mode === "focus";
    };

    /** Inside a year, with no photograph held up. */
    const lookingAround = () => life !== null && store.getState().mode === "inside" && store.getState().photo === null;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      if (lookingAround()) return gazeBy(runtime, -(event.deltaY + event.deltaX) * unit * 0.0009, 0);
      if (!browsing()) return;
      if (event.ctrlKey) {
        // Trackpad pinch arrives as ctrl + wheel.
        orbit.zoom = clamp(orbit.zoom * Math.exp(event.deltaY * unit * 0.01), ORBIT_LIMIT.zoomIn, ORBIT_LIMIT.zoomOut);
        return;
      }
      // Vertical and horizontal gestures both travel; whichever is larger wins.
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (Math.abs(delta) < 0.5) return;
      navigation.scroll(delta * unit);
      store.dispatch({ type: "travel" });
    };

    const focusOn = (index: number) => {
      navigation.goTo(index);
      store.dispatch({ type: "select", index });
    };

    /** Whether there is anything to enter: a year may have no photographs. */
    const enterable = (index: number) => !life || life.periods[index].photos.length > 0;

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const s = store.getState();
      const step = (direction: number) => {
        event.preventDefault();
        if (life && s.mode === "inside") return s.photo === null ? visitYear(runtime, direction) : turnPhoto(runtime, direction);
        if (!browsing()) return;
        if (s.mode === "focus" && s.focus !== null) {
          // Focused: move the extracted slice through time, one layer at a time.
          focusOn(clamp(s.focus + direction * (event.shiftKey ? 10 : 1), 0, navigation.max));
        } else {
          // Observing: travel from one moment to the next.
          navigation.goTo(stepMoment(sampling, navigation.target, direction));
          store.dispatch({ type: "travel" });
        }
      };
      switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
        case "PageDown":
          return step(1);
        case "ArrowLeft":
        case "ArrowUp":
        case "PageUp":
          return step(-1);
        case "Home":
        case "End":
          event.preventDefault();
          if (!browsing()) return;
          navigation.goTo(event.key === "Home" ? 0 : navigation.max);
          store.dispatch({ type: "travel" });
          return;
        case "Enter":
        case " ":
          if (onButton(event)) return;
          event.preventDefault();
          if (s.mode === "observe" && event.key === " ") {
            focusOn(s.hover ?? s.present);
            return;
          }
          if (s.mode === "observe" || s.mode === "focus") {
            const index = s.focus ?? s.hover ?? s.present;
            if (!enterable(index)) return focusOn(index);
            navigation.goTo(index);
          }
          store.dispatch({ type: "enter" });
          return;
        case "Escape":
        case "Backspace":
          event.preventDefault();
          if (s.mode === "observe" && life) turnToSide(runtime);
          else if (s.mode === "observe") {
            orbit.yaw = 0;
            orbit.pitch = 0;
            orbit.zoom = 1;
          }
          store.dispatch({ type: "escape" });
          return;
      }
    };

    const setPointer = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      runtime.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      runtime.pointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
      runtime.pointer.inside = event.pointerType === "mouse" || event.pointerType === "pen";
    };

    let press: { x: number; y: number; id: number; dragging: boolean } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      setPointer(event);
      // A second finger makes it a gesture, not a tap.
      if (onButton(event) || !event.isPrimary) {
        press = null;
        return;
      }
      if (event.button !== 0) return;
      press = { x: event.clientX, y: event.clientY, id: event.pointerId, dragging: false };
    };
    const onPointerMove = (event: PointerEvent) => {
      setPointer(event);
      if (!press || press.id !== event.pointerId) return;
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
      if (life && store.getState().mode === "inside") {
        press.dragging ||= moved > (event.pointerType === "touch" ? TOUCH_SLOP : CLICK_SLOP);
        if (press.dragging && lookingAround()) gazeBy(runtime, event.movementX * 0.0022, -event.movementY * 0.0018);
        return;
      }
      if (event.pointerType === "touch") {
        if (moved > TOUCH_SLOP) press = null;
        return;
      }
      if (!press.dragging && moved > CLICK_SLOP) {
        press.dragging = true;
        element.setPointerCapture(event.pointerId);
        element.classList.add("is-dragging");
      }
      if (press.dragging && browsing() && life) turnBy(runtime, -event.movementX * 0.0035, event.movementY * 0.0025);
      else if (press.dragging && browsing()) {
        orbit.yaw = clamp(orbit.yaw - event.movementX * 0.0035, -ORBIT_LIMIT.yaw, ORBIT_LIMIT.yaw);
        orbit.pitch = clamp(orbit.pitch + event.movementY * 0.0025, -ORBIT_LIMIT.pitchDown, ORBIT_LIMIT.pitchUp);
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!press || press.id !== event.pointerId) return;
      const wasDrag = press.dragging;
      press = null;
      element.classList.remove("is-dragging");
      if (wasDrag && life && browsing()) settleTurn(runtime);
      if (wasDrag) return;
      const s = store.getState();
      if (life && s.mode === "inside") {
        // A click holds a photograph up; the next one puts it back.
        const photo = s.photo === null ? runtime.pickPhoto(runtime.pointer.x, runtime.pointer.y) : null;
        if (photo !== null) store.dispatch({ type: "photo", index: photo });
        else if (s.photo !== null) store.dispatch({ type: "escape" });
        return;
      }
      if (!browsing()) return;
      // A finger does not hover, so look up what is under the tap.
      const index = event.pointerType === "touch" || life ? runtime.pick(runtime.pointer.x, runtime.pointer.y) : s.hover;
      if (index !== null) focusOn(index);
      else if (s.mode === "focus") store.dispatch({ type: "escape" });
    };
    const onPointerCancel = () => {
      press = null;
      element.classList.remove("is-dragging");
    };
    const onPointerLeave = () => {
      runtime.pointer.inside = false;
    };
    const onDoubleClick = (event: MouseEvent) => {
      if (onButton(event)) return;
      const s = store.getState();
      const index = s.hover ?? s.focus;
      if (index === null || !browsing() || !enterable(index)) return;
      navigation.goTo(index);
      store.dispatch({ type: "enter", index });
    };

    // Touch: drag to travel.
    let touch: { y: number; x: number; travelling: boolean; turning?: boolean } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || onButton(event)) return;
      touch = { x: event.touches[0].clientX, y: event.touches[0].clientY, travelling: false };
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!touch || event.touches.length !== 1 || !browsing()) return;
      const t = event.touches[0];
      const dx = touch.x - t.clientX;
      const dy = touch.y - t.clientY;
      if (!touch.travelling && Math.hypot(dx, dy) <= TOUCH_SLOP) return;
      // The first movement decides: sideways turns the block, up and down travels.
      const turning = life !== null && (touch.turning ?? Math.abs(dx) > Math.abs(dy));
      touch = { x: t.clientX, y: t.clientY, travelling: true, turning };
      if (turning) {
        event.preventDefault();
        return turnBy(runtime, dx * 0.006, 0);
      }
      navigation.scroll((Math.abs(dy) > Math.abs(dx) ? dy : dx) * 2.2);
      store.dispatch({ type: "travel" });
      event.preventDefault();
    };
    const onTouchEnd = () => {
      if (touch?.turning) settleTurn(runtime);
      touch = null;
    };

    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointercancel", onPointerCancel);
    element.addEventListener("pointerleave", onPointerLeave);
    element.addEventListener("dblclick", onDoubleClick);
    element.addEventListener("touchstart", onTouchStart, { passive: true });
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("touchend", onTouchEnd);
    element.addEventListener("touchcancel", onTouchEnd);
    window.addEventListener("keydown", onKey);
    return () => {
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("pointercancel", onPointerCancel);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("dblclick", onDoubleClick);
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("touchend", onTouchEnd);
      element.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKey);
    };
  }, [runtime, element]);
}
