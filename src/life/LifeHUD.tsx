import { useEffect, useRef, useState } from "react";
import { useRuntime, useTemporalState } from "../scene/runtime";
import { useTouch } from "../ui/TemporalHUD";
import type { LifeArchive, Slicing } from "./archive";
import { turnPhoto, turnToFront, turnToSide, visitYear } from "./view";

/** Seconds the running year stays after travel stops. */
const TRAVEL_LINGER = 1.4;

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
  const release = () => store.dispatch({ type: "escape" });
  const enter = () => {
    if (focus !== null) navigation.goTo(focus);
    store.dispatch({ type: "enter" });
  };

  const verb = touch ? "点" : "点击";
  let hint = "";
  if (mode === "observe" && facing) hint = hover === null ? `${verb}任意一张照片，抽出它所在的${slicing === 1 ? "那一年" : "那半年"}` : `这一张来自 ${periods[hover].title}`;
  else if (mode === "observe" && !interacted) hint = touch ? "上下滑动穿过岁月，左右滑动转动它" : "滚动穿过岁月，拖动转动它";
  else if (mode === "inside" && photo === null) hint = `${touch ? "滑动" : "拖动"}环顾四周，${verb}一张照片拿近看`;

  return (
    <div
      className={`hud life-hud mode-${mode} ${examining ? "is-examining" : ""} ${travelling ? "is-travelling" : ""} ${photo !== null ? "is-holding" : ""} ${facing ? "is-facing" : ""}`}
    >
      <header className="hud-archive">
        <h1>{pack.name}</h1>
        <p>
          {pack.years.length} 年，{slicing === 1 ? "每一年" : "每半年"}是一片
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
          {photo !== null
            ? `第 ${photo + 1} 张，共 ${count} 张`
            : `${pack.birth === null ? "" : `${age} 岁 · `}${count ? `${count} 张照片` : `${span}没有照片`}`}
        </span>
        {photo !== null && pack.sample && <span className="life-detail">以后这里会写着拍摄的日期、地点，和一句想记住的话。</span>}
      </section>

      <p className={`life-hint ${hint ? "is-visible" : ""}`}>{hint}</p>

      <div className="hud-actions">
        {mode === "observe" && (
          <>
            <div className="life-slicing" role="group" aria-label="每一片的时长">
              {([1, 2] as const).map((option) => (
                <button key={option} type="button" aria-pressed={option === slicing} onClick={() => onSlicing(option)}>
                  {option === 1 ? "一年一片" : "半年一片"}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => (facing ? turnToSide(runtime) : turnToFront(runtime))}>
              {facing ? "转回侧面" : "转到正面"}
            </button>
          </>
        )}
        {mode === "focus" && (
          <>
            <button type="button" onClick={release}>
              放回去
            </button>
            <button type="button" className="is-main" onClick={enter}>
              进入{span}
            </button>
          </>
        )}
        {mode === "inside" && (
          <>
            <button type="button" disabled={photo === null && index === 0} onClick={() => (photo === null ? visitYear(runtime, -1) : turnPhoto(runtime, -1))}>
              {photo === null ? (slicing === 1 ? "前一年" : "前半年") : "上一张"}
            </button>
            <button
              type="button"
              disabled={photo === null && index === navigation.max}
              onClick={() => (photo === null ? visitYear(runtime, 1) : turnPhoto(runtime, 1))}
            >
              {photo === null ? (slicing === 1 ? "后一年" : "后半年") : "下一张"}
            </button>
            <button type="button" className="is-main" onClick={release}>
              {photo === null ? "回到外面" : "放回去"}
            </button>
          </>
        )}
      </div>

      <p className="visually-hidden" aria-live="polite">
        {examining ? `${title}，${count} 张照片${mode === "inside" ? `，已进入${span}` : ""}` : ""}
      </p>
    </div>
  );
}
