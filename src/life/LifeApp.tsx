import { useEffect, useMemo, useState } from "react";
import type { LifePack } from "./pack";
import { createLifeRuntime, LifeContext, useLife, useLifeState } from "./runtime";
import { LifeScene } from "./scene/LifeScene";
import { useLifeInput } from "./useLifeInput";

export function LifeApp({ pack }: { pack: LifePack }) {
  const runtime = useMemo(
    () => createLifeRuntime(pack, window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false),
    [pack],
  );
  useEffect(() => {
    // Handy for inspecting the engine from the devtools console.
    if (import.meta.env.DEV) (window as unknown as { life: unknown }).life = runtime;
  }, [runtime]);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  useLifeInput(runtime, stage);
  return (
    <LifeContext.Provider value={runtime}>
      <main className="life" ref={setStage}>
        <LifeScene runtime={runtime} />
        <LifeHUD />
      </main>
    </LifeContext.Provider>
  );
}

function LifeHUD() {
  const runtime = useLife();
  const { pack, store } = runtime;
  const mode = useLifeState((s) => s.mode);
  const age = useLifeState((s) => s.age);
  const photo = useLifeState((s) => s.photo);
  const hover = useLifeState((s) => s.hover);
  const { years, birth } = pack;
  const last = years.length - 1;
  const title = (a: number) => (birth === null ? `${a} 岁` : `${birth + a}`);
  const detail = (a: number) => `${birth === null ? "" : `${a} 岁 · `}${years[a].length} 张照片`;
  const go = (next: number) => {
    store.dispatch({ type: "age", age: next });
    runtime.cursorTarget = store.getState().age;
  };

  useEffect(() => {
    document.body.style.cursor = hover === null ? "" : "pointer";
  }, [hover]);

  return (
    <div className={`life-hud is-${mode}`}>
      <header>
        <h1>{pack.name}</h1>
        <p>
          {years.length} 年的照片，拼成一个人
          {pack.sample && <span>示例照片，并非真实经历</span>}
          {pack.credits && (
            <a href={pack.credits} target="_blank" rel="noreferrer">
              照片作者与授权
            </a>
          )}
        </p>
      </header>

      {mode !== "portrait" && (
        <button type="button" className="life-back" onClick={() => store.dispatch({ type: "back" })}>
          {mode === "timeline" ? "回到头像" : mode === "year" ? "合上这一年" : "放回去"}
        </button>
      )}

      {mode === "portrait" && (
        <footer>
          <p className="life-hint">{hover === null ? "转动头像，看见每一年" : `这一片来自 ${title(hover)}`}</p>
          <button type="button" onClick={() => store.dispatch({ type: "enter" })}>
            走进这一生
          </button>
        </footer>
      )}

      {mode === "timeline" && (
        <footer>
          <h2>{title(age)}</h2>
          <p>{detail(age)}</p>
          <button type="button" disabled={!years[age].length} onClick={() => store.dispatch({ type: "open" })}>
            展开这一年
          </button>
          <label>
            <span>{title(0)}</span>
            <input
              type="range"
              min={0}
              max={last}
              value={age}
              aria-label="年份"
              aria-valuetext={title(age)}
              onChange={(e) => go(Number(e.target.value))}
            />
            <span>{title(last)}</span>
          </label>
        </footer>
      )}

      {mode === "year" && (
        <footer className="life-row">
          <button type="button" disabled={age === 0} onClick={() => go(age - 1)}>
            前一年
          </button>
          <div>
            <h2>{title(age)}</h2>
            <p>{detail(age)}</p>
          </div>
          <button type="button" disabled={age === last} onClick={() => go(age + 1)}>
            后一年
          </button>
        </footer>
      )}

      {mode === "photo" && (
        <aside>
          <h2>{title(age)}</h2>
          <p>
            第 {photo + 1} 张，共 {years[age].length} 张
          </p>
          {pack.sample && <p>以后这里会写着拍摄的日期、地点，和一句想记住的话。</p>}
          <div>
            <button type="button" onClick={() => store.dispatch({ type: "photo", photo: photo - 1 })}>
              上一张
            </button>
            <button type="button" onClick={() => store.dispatch({ type: "photo", photo: photo + 1 })}>
              下一张
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
