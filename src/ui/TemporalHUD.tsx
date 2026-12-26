import { useEffect, useRef, useState } from "react";
import { sliceLabel } from "../engine";
import { useRuntime, useTemporalState } from "../scene/runtime";

/** Seconds the running date stays after travel stops. */
const TRAVEL_LINGER = 1.4;

/** Whether the observer is using touch: a guess from the device, corrected by each press. */
export function useTouch() {
  const [touch, setTouch] = useState(() => window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false);
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      // A press on a button must not remove the button before its click arrives.
      if (event.target instanceof Element && event.target.closest("button")) return;
      setTouch(event.pointerType === "touch");
    };
    window.addEventListener("pointerdown", onPress);
    return () => window.removeEventListener("pointerdown", onPress);
  }, []);
  return touch;
}

/**
 * Almost no interface. At rest only the archive's name remains, faintly.
 * While travelling, the date of the present runs like an odometer and then
 * fades; metadata appears only when a slice has been drawn out of the block.
 * On touch, where there are no keys, buttons enter and leave a moment.
 * The running values update straight into the DOM every frame; everything
 * else re-renders only when the interaction state changes.
 */
export function TemporalHUD() {
  const runtime = useRuntime();
  const { dataset, navigation, sampling, layout } = runtime;
  const mode = useTemporalState((s) => s.mode);
  const focus = useTemporalState((s) => s.focus);
  const interacted = useTemporalState((s) => s.interacted);
  const touch = useTouch();
  const root = useRef<HTMLDivElement>(null);
  const date = useRef<HTMLSpanElement>(null);
  const index = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    let lastLabel = "";
    let lastIndex = -1;
    let lastMoved = -Infinity;
    let travelling = false;
    const tick = (now: number) => {
      const position = focus ?? navigation.position;
      const label = sliceLabel(dataset, sampling, position);
      if (label !== lastLabel && date.current) date.current.textContent = lastLabel = label;
      const i = Math.round(position);
      if (i !== lastIndex && index.current) {
        index.current.textContent = `${String(i + 1).padStart(3, "0")} / ${layout.count}`;
        lastIndex = i;
      }
      if (Math.abs(navigation.velocity) > 0.8) lastMoved = now;
      const moving = now - lastMoved < TRAVEL_LINGER * 1000;
      if (moving !== travelling && root.current) {
        travelling = moving;
        root.current.classList.toggle("is-travelling", moving);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [dataset, navigation, sampling, layout, focus]);

  // The first-run hint leaves after the first movement, or on its own.
  const [hintExpired, setHintExpired] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setHintExpired(true), 14000);
    return () => window.clearTimeout(timer);
  }, []);

  const moment = focus !== null ? dataset.moments[runtime.momentOf(focus)] : null;
  const examining = mode !== "observe" && moment !== null;

  let hint = "";
  const intro = mode === "observe" && !interacted && !hintExpired;
  if (intro) hint = `${touch ? "Swipe" : "Scroll"} to travel through time · ${touch ? "Tap" : "Click"} to draw out a moment`;
  else if (touch) hint = "";
  else if (mode === "focus") hint = "Enter — step inside\n← → — move through time\nEsc — release";
  else if (mode === "inside") hint = "Esc — return to the archive";
  // Keep the last words on screen while they fade out.
  const [shownHint, setShownHint] = useState({ text: hint, intro });
  useEffect(() => {
    if (hint) setShownHint({ text: hint, intro });
  }, [hint, intro]);

  const release = () => runtime.store.dispatch({ type: "escape" });
  const enter = () => {
    if (focus !== null) navigation.goTo(focus);
    runtime.store.dispatch({ type: "enter" });
  };

  return (
    <div ref={root} className={`hud mode-${mode} ${examining ? "is-examining" : ""} ${touch ? "is-touch" : ""}`}>
      <header className="hud-archive">
        <span className="hud-kicker">Temporal Archive</span>
        <span className="hud-title">{dataset.title}</span>
      </header>

      <section className="hud-moment" aria-hidden="true">
        <span className="hud-date" ref={date} />
        <span className="hud-index">
          Slice <span ref={index} />
        </span>
        <div className="hud-detail">
          {moment?.phase && <span className="hud-phase">{moment.phase}</span>}
          {moment?.title && <h2>{moment.title}</h2>}
          {moment?.description && <p>{moment.description}</p>}
          {moment?.attributes && (
            <dl>
              {Object.entries(moment.attributes).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>

      <div className={`hud-hint ${hint ? "is-visible" : ""} ${shownHint.intro ? "is-intro" : ""}`}>{shownHint.text}</div>

      {touch && mode === "focus" && (
        <div className="hud-actions">
          <button type="button" onClick={release}>
            Release
          </button>
          <button type="button" onClick={enter}>
            Step inside
          </button>
        </div>
      )}
      {touch && mode === "inside" && (
        <div className="hud-actions">
          <button type="button" onClick={release}>
            Return to the archive
          </button>
        </div>
      )}

      <p className="visually-hidden" aria-live="polite">
        {moment
          ? `${moment.timeLabel}${moment.phase ? `, ${moment.phase}` : ""}. ${moment.title ?? ""}. ${
              mode === "inside"
                ? `Inside this moment. ${touch ? "" : "Press Escape to return."}`
                : touch
                  ? ""
                  : "Press Enter to step inside."
            }`
          : ""}
      </p>
    </div>
  );
}

/** A brief title card while the volume assembles. */
export function TemporalIntro({ title, line = "Time is not a timeline. Time is a space." }: { title?: string; line?: string }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGone(true), title ? 2600 : 1600);
    return () => window.clearTimeout(timer);
  }, [title]);
  return (
    <div className={`intro ${title ? "is-person" : ""} ${gone ? "is-gone" : ""}`} aria-hidden="true">
      <span className="intro-title">{title ?? "Temporal Slices"}</span>
      <span className="intro-line">{line}</span>
    </div>
  );
}
