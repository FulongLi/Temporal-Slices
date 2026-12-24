import { useEffect, useMemo, useState } from "react";
import { parseSliceCount, type TemporalDataset } from "../engine";
import type { LifeArchive } from "../life/archive";
import { LifeHUD } from "../life/LifeHUD";
import { createRuntime, RuntimeContext } from "../scene/runtime";
import { TemporalScene } from "../scene/TemporalScene";
import { TemporalHUD, TemporalIntro } from "../ui/TemporalHUD";
import { useTemporalInput } from "../ui/useTemporalInput";
import { parseQuality } from "../volume/SpectralLook";

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** What the volume holds: a dataset, and the person whose life it is, if it is one. */
export interface Archive {
  dataset: TemporalDataset;
  life?: LifeArchive;
}

export function App({ archive }: { archive: Archive }) {
  const runtime = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return createRuntime(archive.dataset, {
      life: archive.life,
      reducedMotion: prefersReducedMotion(),
      baseUrl: import.meta.env.BASE_URL,
      count: parseSliceCount(params.get("slices")),
      quality: parseQuality(params.get("quality")),
    });
  }, [archive]);

  useEffect(() => {
    void runtime.textures.loadAll(runtime.momentOf(runtime.navigation.present));
    // Handy for inspecting the engine from the devtools console.
    if (import.meta.env.DEV) (window as unknown as { temporal: unknown }).temporal = runtime;
  }, [runtime]);

  const [stage, setStage] = useState<HTMLElement | null>(null);
  useTemporalInput(runtime, stage);

  return (
    <RuntimeContext.Provider value={runtime}>
      <main className="stage" ref={setStage}>
        <TemporalScene runtime={runtime} />
        {archive.life ? <LifeHUD life={archive.life} /> : <TemporalHUD />}
        <TemporalIntro line={archive.life && "时间不是一条线，而是一个空间。"} />
      </main>
    </RuntimeContext.Provider>
  );
}
