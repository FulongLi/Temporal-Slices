import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Vector2, Vector3, type Mesh, type PerspectiveCamera } from "three";
import {
  clamp,
  damp,
  ENTER_GROW,
  fieldPhase,
  FOCUS_GROW,
  lerp,
  REFERENCE,
  pickSlice,
  rayHitsSlice,
  slicePose,
  smoothstep,
  Spring,
  SWAP_POINT,
  vec3,
} from "../engine";
import { GATHER } from "../life/engine/portrait";
import { PortraitTiles } from "../life/PortraitTiles";
import { useRuntime } from "../scene/runtime";
import { createVolumeGeometry } from "./TemporalVolumeGeometry";
import { applyQuality, createVolumeMaterial, exposureGain, volumeUniforms, WAVE_SLOTS } from "./TemporalVolumeMaterial";
import { SPECTRAL_LOOK, type SpectralQuality } from "./SpectralLook";

/**
 * The whole archive as one object: every slice of the volume in a single
 * instanced draw call. This component only turns engine state into
 * uniforms and works out which slice the pointer is over; all geometry,
 * motion and light happen on the GPU.
 */
export function TemporalVolume() {
  const runtime = useRuntime();
  const { layout, sampling, textures } = runtime;
  const mesh = useRef<Mesh>(null);
  const volume = useMemo(() => createVolumeGeometry(sampling), [sampling]);
  const material = useMemo(
    () => createVolumeMaterial({ layout, images: textures.array, blank: textures.blank, embedded: runtime.life !== null }),
    [layout, textures, runtime.life],
  );
  useEffect(
    () => () => {
      volume.dispose();
      material.dispose();
    },
    [volume, material],
  );

  // Pointing: the extracted slice first, then wherever the ray enters the
  // visible block (the present face, or a deeper slice through a side).
  const camera = useThree((s) => s.camera);
  const raycaster = useThree((s) => s.raycaster);
  useEffect(() => {
    const ndc = new Vector2();
    runtime.pick = (x, y) => {
      if (runtime.intro <= 0.6) return null;
      raycaster.setFromCamera(ndc.set(x, y), camera);
      const { origin: o, direction: d } = raycaster.ray;
      const origin = vec3(o.x, o.y, o.z);
      const dir = vec3(d.x, d.y, d.z);
      if (runtime.life && runtime.front > 0.1) return runtime.front > 0.9 ? runtime.life.pickPortrait(layout, origin, dir) : null;
      const { index, amount } = runtime.focus.current;
      if (index >= 0 && amount > 0.5) {
        const pose = slicePose(layout, index, amount);
        if (rayHitsSlice(pose, layout.sliceWidth, layout.sliceHeight, origin, dir)) return index;
      }
      return pickSlice(layout, origin, dir, clamp(runtime.navigation.position - 0.5, 0, layout.count - 1));
    };
    return () => {
      runtime.pick = () => null;
    };
  }, [runtime, layout, camera, raycaster]);

  const waves = useMemo(() => new Float32Array(WAVE_SLOTS * 4), []);
  const direction = useMemo(() => new Vector3(), []);
  const hover = useRef({ index: -1, spring: new Spring(0, 9, 1) });
  const high = useRef(0);
  const quality = useRef<SpectralQuality | null>(null);
  const lastView = useRef<{ position: Vector3; direction: Vector3 } | null>(null);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const m = mesh.current;
    if (!m) return;
    const T = runtime.transition;
    m.visible = T.progress < SWAP_POINT;
    if (!m.visible) return;

    const camera = state.camera as PerspectiveCamera;
    const s = runtime.store.getState();
    const nav = runtime.navigation;
    const u = volumeUniforms(material);
    const { current: cur, previous: prev } = runtime.focus;
    const passage = T.progress > 0 || s.mode === "entering";
    const phase = fieldPhase(T.progress);

    volume.sortFor(layout.sliceAt(camera.position.z));

    u.uTime.value = runtime.clock;
    const devicePx = state.size.height * state.viewport.dpr;
    u.uPixelScale.value = (devicePx * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
    const gathered = lerp(1, GATHER, runtime.front);
    u.uSpacing.value = REFERENCE.spacing * gathered;
    u.uFrontZ.value = layout.frontZ * gathered;
    if (runtime.life) {
      // Snapshots average to grey where drawn frames do not, so they are kept
      // deeper and richer; facing the portrait, the glass steps back.
      u.uVeil.value = lerp(1, 0.12, runtime.front);
      u.uMemory.value.set(1.6, 1.85);
      u.uFilmLight.value.x = SPECTRAL_LOOK.filmGain * lerp(3, 1.6, runtime.front);
      u.uBlur.value = 2;
      u.uHighlight.value.set(SPECTRAL_LOOK.highlight * lerp(0.4, 0.12, runtime.front), SPECTRAL_LOOK.sheen * lerp(1, 0.4, runtime.front));
    }
    u.uCursor.value = nav.position;
    u.uTravel.value = runtime.frame.travel;
    u.uIntro.value = smoothstep(0, 0.75, runtime.intro);
    u.uDim.value = passage ? phase.dim : 0;
    u.uGain.value = runtime.life ? lerp(0.74, 0.5, runtime.front) : damp(u.uGain.value, exposureGain(textures.meanLuminance()), 3, dt);

    runtime.waves.write(waves);
    u.uWaves.value.forEach((v, i) => v.fromArray(waves, i * 4));

    // Optics. Colour answers movement: the observer's own motion (camera
    // translation and turning) and travel through time, smoothed.
    if (quality.current !== runtime.quality) applyQuality(material, (quality.current = runtime.quality));
    const view = lastView.current ?? (lastView.current = { position: camera.position.clone(), direction: new Vector3() });
    camera.getWorldDirection(direction);
    if (view.direction.lengthSq() === 0) view.direction.copy(direction);
    const moving =
      rawDt > 0
        ? camera.position.distanceTo(view.position) / rawDt / 9 + direction.angleTo(view.direction) / rawDt / 0.6 + Math.abs(runtime.frame.travel)
        : 0;
    view.position.copy(camera.position);
    view.direction.copy(direction);
    runtime.frame.motion = damp(runtime.frame.motion, runtime.reducedMotion ? 0 : clamp(moving), 2.5, dt);
    u.uMotion.value = runtime.frame.motion;
    const o = runtime.frame.optics;
    u.uPassage.value.set(o.film * SPECTRAL_LOOK.passageFilm, o.spread, o.dispersion * SPECTRAL_LOOK.passageDispersion, o.interference);

    u.uFocus.value.set(cur.index, cur.index >= 0 ? cur.amount : 0, prev.index, prev.index >= 0 ? prev.amount : 0);
    u.uFocusScale.value.set(1 + FOCUS_GROW * cur.amount + (passage ? ENTER_GROW * phase.lift : 0), 1 + FOCUS_GROW * prev.amount);
    u.uEnter.value.set(
      passage ? 0.2 * cur.amount + phase.distort * 1.3 : 0.2 * cur.amount,
      passage ? phase.distort * 0.35 : 0,
      0,
    );

    // Full resolution for the focused slice once its moments have arrived.
    if (cur.index >= 0) {
      const a = sampling.a[cur.index];
      const b = sampling.b[cur.index];
      const blend = sampling.blend[cur.index];
      const ha = textures.high[a];
      const hb = textures.high[b];
      const ready = (blend > 0.999 || ha !== null) && (blend < 0.001 || hb !== null);
      u.uHighA.value = ha ?? hb ?? textures.blank;
      u.uHighB.value = hb ?? ha ?? textures.blank;
      high.current = ready ? damp(high.current, 1, 4, dt) : 0;
    } else high.current = 0;
    u.uHighReady.value = high.current;

    const browsing = s.mode === "observe" || s.mode === "focus";
    const picked = browsing && runtime.pointer.inside ? runtime.pick(runtime.pointer.x, runtime.pointer.y) : null;
    if (picked !== s.hover) {
      runtime.store.dispatch({ type: "hover", index: picked });
      document.body.style.cursor = picked !== null ? "pointer" : "";
    }
    const h = hover.current;
    if (picked !== null && picked !== cur.index) h.index = picked;
    const amount = h.spring.update(picked !== null && picked !== cur.index ? 1 : 0, dt);
    u.uHover.value.set(h.index, clamp(amount));
  });

  return (
    <>
      {runtime.life && <PortraitTiles life={runtime.life} volume={material} />}
      <mesh ref={mesh} geometry={volume.geometry} material={material} frustumCulled={false} raycast={() => null} />
    </>
  );
}
