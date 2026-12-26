import { useEffect, useMemo, useRef, useState } from "react";
import { parseSliceCount, type TemporalDataset } from "../engine";
import { createLifeArchive, type Slicing } from "../life/archive";
import { LifeHUD } from "../life/LifeHUD";
import type { LifePack } from "../life/pack";
import { readSlicing, rememberSlicing } from "../life/slicing";
import { lifeSpan } from "../life/words";
import { createRuntime, RuntimeContext, type TemporalRuntime } from "../scene/runtime";
import { TemporalScene } from "../scene/TemporalScene";
import { TemporalHUD, TemporalIntro } from "../ui/TemporalHUD";
import { useTemporalInput } from "../ui/useTemporalInput";
import { parseQuality } from "../volume/SpectralLook";

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** What the volume holds: a dataset, or a person's photographs. */
export type Archive = { dataset: TemporalDataset } | { pack: LifePack };

/** How far assembled the block already is when it is cut anew. */
const RECUT = 0.45;

export function App({ archive }: { archive: Archive }) {
  const pack = "pack" in archive ? archive.pack : null;
  const [slicing, setSlicing] = useState<Slicing>(readSlicing);
  const last = useRef<TemporalRuntime | null>(null);
  const runtime = useMemo(() => {
    const life = pack ? createLifeArchive(pack, slicing) : undefined;
    const params = new URLSearchParams(window.location.search);
    const before = last.current;
    const next = createRuntime(life?.dataset ?? (archive as { dataset: TemporalDataset }).dataset, {
      life,
      // The block is cut again where it stands, at the same time of life.
      start: before?.life && life ? Math.floor(before.navigation.present / before.life.slicing) * life.slicing : undefined,
      reducedMotion: prefersReducedMotion(),
      baseUrl: import.meta.env.BASE_URL,
      count: parseSliceCount(params.get("slices")),
      quality: before?.quality ?? parseQuality(params.get("quality")),
    });
    if (before) {
      Object.assign(next.orbit, before.orbit);
      next.clock = before.clock;
      next.intro = next.reducedMotion ? 1 : RECUT;
    }
    return (last.current = next);
  }, [archive, pack, slicing]);

  useEffect(() => {
    void runtime.textures.loadAll(runtime.momentOf(runtime.navigation.present));
    // Handy for inspecting the engine from the devtools console.
    if (import.meta.env.DEV) (window as unknown as { temporal: unknown }).temporal = runtime;
    // Once the scene has let go of them.
    return () => void window.setTimeout(() => runtime.textures.dispose(), 1000);
  }, [runtime]);

  const [stage, setStage] = useState<HTMLElement | null>(null);
  useTemporalInput(runtime, stage);

  return (
    <RuntimeContext.Provider value={runtime}>
      <main className="stage" ref={setStage}>
        <TemporalScene runtime={runtime} />
        {runtime.life ? (
          <LifeHUD
            life={runtime.life}
            onSlicing={(next) => {
              rememberSlicing(next);
              setSlicing(next);
            }}
          />
        ) : (
          <TemporalHUD />
        )}
        {pack && !pack.sample ? (
          <TemporalIntro title={pack.name} line={[lifeSpan(pack), pack.dedication].filter(Boolean).join("　")} />
        ) : (
          <TemporalIntro line={pack ? "时间不是一条线，而是一个空间。" : undefined} />
        )}
      </main>
    </RuntimeContext.Provider>
  );
}
