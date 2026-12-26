import { useEffect, useRef, useState } from "react";
import { useRuntime, useTemporalState } from "../scene/runtime";
import { useTouch } from "../ui/TemporalHUD";
import type { LifeArchive, Slicing } from "./archive";
import { turnPhoto, turnToFront, turnToSide, visitYear } from "./view";
import { closingOf, dayTaken, lifeSpan, neighbour } from "./words";

/** Seconds after travel stops before words come back. */
const TRAVEL_LINGER = 0.9;

/** The words around a person's archive, and a button for every step in and out. */
export function LifeHUD({ life, onSlicing }: { life: LifeArchive; onSlicing: (slicing: Slicing) => void }) {
  const runtime = useRuntime();
  const { store, navigation } = runtime;
  const { pack, periods, slicing } = life;
  const span = slicing === 1 ? "这一年" : "这半年";
  const mode = useTemporalState((s) => s.mode);
  const focus = useTemporalState((s) => s.focus);
  const photo = useTemporalState((s) => s.photo);
  const present = useTemporalState((s) => s.present);
  const hover = useTemporalState((s) => s.hover);
  const interacted = useTemporalState((s) => s.interacted);
  const touch = useTouch();

  // What changes with the view rather than the state is watched every frame.
  const [facing, setFacing] = useState(false);
  const [travelling, setTravelling] = useState(false);
  const lastMoved = useRef(-Infinity);
  useEffect(() => {
    let frame = 0;
    const tick = (now: number) => {
      setFacing(runtime.front > 0.5);
      if (Math.abs(navigation.velocity) > 0.3) lastMoved.current = now;
      setTravelling(now - lastMoved.current < TRAVEL_LINGER * 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [runtime, navigation]);

  const examining = mode !== "observe" && focus !== null;
  const index = examining ? focus : facing && hover !== null ? hover : present;
  const { age, title, photos } = periods[index];
  const count = photos.length;
  const held = photo === null ? null : photos[photo];
  const atEnd = mode === "observe" && !facing && present === navigation.max;
  const release = () => store.dispatch({ type: "escape" });
  const open = () => {
    navigation.goTo(present);
    store.dispatch({ type: "select", index: present });
  };
  const enter = () => {
    if (focus !== null) navigation.goTo(focus);
    store.dispatch({ type: "enter" });
  };

  // Someone who has opened a slice once needs no more telling.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (examining) setOpened(true);
  }, [examining]);

  // A button pressed from the keyboard may go away with its step; the next one takes over.
  const actions = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);
  useEffect(() => {
    if (!byKeyboard.current || document.activeElement !== document.body) return;
    const next = actions.current?.querySelector<HTMLElement>("button.is-main") ?? actions.current?.querySelector<HTMLElement>("button:enabled");
    next?.focus();
  }, [mode, photo, atEnd]);

  const verb = touch ? "点" : "点击";
  let hint = "";
  if (mode === "observe" && facing) hint = hover === null ? `${verb}任意一张照片，抽出它所在的${slicing === 1 ? "那一年" : "那半年"}` : `这一张来自 ${periods[hover].title}`;
  else if (mode === "observe" && !interacted) hint = touch ? "上下滑动穿过岁月，左右滑动转动，点一片看照片" : "滚动穿过岁月，拖动转动它，点一片看那时的照片";
  else if (mode === "observe" && !opened && !travelling && !atEnd) hint = `${verb}一片，看${slicing === 1 ? "那一年" : "那半年"}的照片`;
  else if (mode === "inside" && photo === null) hint = `${touch ? "滑动" : "拖动"}环顾四周，${verb}一张照片拿近看`;

  // What was written about this photograph, or about this year.
  let note = held === null ? pack.notes?.[age] : pack.captions?.[held];
  if (held !== null && !note && pack.sample) note = "这里可以写下拍摄的地点，和一句想记住的话。";

  /** Going on from inside a year: the button names the year when it is not the next one. */
  const onward = (step: number) => {
    const to = photo === null ? neighbour(periods, index, step) : index;
    const near = slicing === 1 ? (step < 0 ? "前一年" : "后一年") : step < 0 ? "前半年" : "后半年";
    const label = photo !== null ? (step < 0 ? "上一张" : "下一张") : to === null || to === index + step ? near : `去 ${periods[to].title}`;
    return (
      <button type="button" disabled={to === null || (photo !== null && count < 2)} onClick={() => (photo === null ? visitYear(runtime, step) : turnPhoto(runtime, step))}>
        {label}
      </button>
    );
  };

  return (
    <div
      className={`hud life-hud mode-${mode} ${examining ? "is-examining" : ""} ${travelling ? "is-travelling" : ""} ${photo !== null ? "is-holding" : ""} ${facing ? "is-facing" : ""} ${hover !== null ? "is-pointing" : ""}`}
    >
      <header className="hud-archive">
        <h1>{pack.name}</h1>
        <p>
          {pack.birth === null ? `${pack.years.length} 年，${slicing === 1 ? "每一年" : "每半年"}是一片` : lifeSpan(pack)}
          {pack.dedication && <span>{pack.dedication}</span>}
          {pack.sample && <span>示例照片，并非真实经历</span>}
          {pack.credits && (
            <a href={pack.credits} target="_blank" rel="noreferrer">
              照片作者与授权
            </a>
          )}
        </p>
      </header>

      <section className="hud-moment" aria-hidden="true">
        <span className="hud-date">{title}</span>
        <span className="life-detail">
          {held !== null
            ? [dayTaken(pack.dates?.[held]), `第 ${photo! + 1} 张，共 ${count} 张`].filter(Boolean).join(" · ")
            : `${pack.birth === null ? "" : `${age} 岁 · `}${count ? `${count} 张照片` : `${span}没有留下照片`}`}
        </span>
        {note && <span className="life-note">{note}</span>}
      </section>

      <p className={`life-hint ${hint ? "is-visible" : ""}`}>{hint}</p>

      <p className={`life-closing ${atEnd && !travelling ? "is-visible" : ""}`} aria-hidden="true">
        {closingOf(pack)}
      </p>

      {mode === "observe" && (
        <div className="life-slicing" role="group" aria-label="每一片的时长">
          {([1, 2] as const).map((option) => (
            <button key={option} type="button" aria-pressed={option === slicing} onClick={() => onSlicing(option)}>
              {option === 1 ? "一年一片" : "半年一片"}
            </button>
          ))}
        </div>
      )}

      <div
        className="hud-actions"
        ref={actions}
        onFocus={(event) => (byKeyboard.current = event.target.matches(":focus-visible"))}
        onPointerDown={() => (byKeyboard.current = false)}
      >
        {mode === "observe" && (
          <>
            {atEnd && (
              <button type="button" onClick={() => navigation.goTo(0)}>
                回到开头
              </button>
            )}
            <button type="button" onClick={() => (facing ? turnToSide(runtime) : turnToFront(runtime))}>
              {facing ? "转回侧面" : "转到正面"}
            </button>
            {!facing && (
              <button type="button" className="is-main" disabled={!count} onClick={open}>
                打开{span}
              </button>
            )}
          </>
        )}
        {mode === "focus" && (
          <>
            <button type="button" onClick={release}>
              放回去
            </button>
            <button type="button" className="is-main" disabled={!count} onClick={enter}>
              进入{span}
            </button>
          </>
        )}
        {mode === "inside" && (
          <>
            {onward(-1)}
            {onward(1)}
            <button type="button" className="is-main" onClick={release}>
              {photo === null ? "回到外面" : "放回去"}
            </button>
          </>
        )}
      </div>

      <p className="visually-hidden" aria-live="polite">
        {travelling
          ? ""
          : held !== null
            ? `${title}，第 ${photo! + 1} 张，${note ?? ""}`
            : examining || (interacted && !facing)
              ? `${title}，${count ? `${count} 张照片` : "没有留下照片"}${mode === "inside" ? `，已进入${span}` : ""}${atEnd ? `。${closingOf(pack)}` : ""}`
              : ""}
      </p>
    </div>
  );
}
