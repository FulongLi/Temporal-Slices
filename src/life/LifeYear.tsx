import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  type Texture,
} from "three";
import { clamp, damp, MEMBRANE_DISTANCE, MOMENT_DEPTH, momentPhase, smoothstep, SWAP_POINT } from "../engine";
import { FOV, MOMENT_ORIGIN } from "../scene/constants";
import { useRuntime } from "../scene/runtime";
import fragmentShader from "../shaders/ring.frag.glsl?raw";
import vertexShader from "../shaders/ring.vert.glsl?raw";
import { withSpectral } from "../volume/SpectralLook";
import { sheetFor, type LifeArchive } from "./archive";
import { arrangeRing, createRingBuffers, ECHOES, echoesFor, pickInRing, type RingPose } from "./engine/ring";
import { DETAIL_COLS, thumbPlace, thumbTexture, yearTexture } from "./textures";

/** Seconds for one year to give way to another, and for a photograph to come forward. */
const SWITCH = 0.75;
const SELECT = 0.7;

/** Inside a slice: the year's photographs, opening out around the observer. */
export function LifeYear({ life }: { life: LifeArchive }) {
  const runtime = useRuntime();
  const { pack, periods } = life;
  const size = useThree((s) => s.size);
  const capacity = useMemo(() => Math.max(1, ...periods.map((p) => p.photos.length)) + ECHOES, [periods]);
  const buffers = useMemo(() => createRingBuffers(capacity), [capacity]);
  const parts = useMemo(() => {
    const plane = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute("position", plane.getAttribute("position"));
    g.setAttribute("uv", plane.getAttribute("uv"));
    const place = new InstancedBufferAttribute(buffers.place, 4).setUsage(DynamicDrawUsage);
    const look = new InstancedBufferAttribute(buffers.look, 4).setUsage(DynamicDrawUsage);
    const thumb = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    const slot = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    g.setAttribute("aPlace", place);
    g.setAttribute("aLook", look);
    g.setAttribute("aThumb", thumb);
    g.setAttribute("aSlot", slot);
    g.instanceCount = 0;
    const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;
    const thumbs = thumbTexture(pack);
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader,
      fragmentShader: withSpectral(fragmentShader),
      side: DoubleSide,
      uniforms: {
        uThumbs: { value: thumbs },
        uDetail: { value: blank as Texture },
        uDetailGrid: { value: new Vector2(DETAIL_COLS, 1) },
        uDetailReady: { value: 0 },
        uTime: { value: 0 },
      },
    });
    return { geometry: g, place, look, thumb, slot, blank, thumbs, material };
  }, [pack, buffers, capacity]);
  /** The year on show, its full-size photographs, and what is in motion. */
  const shown = useRef({ age: -1, detail: null as Texture | null, request: 0, shown: 1, select: 0, photo: -1, yaw: 0, pitch: 0 });
  useEffect(
    () => () => {
      shown.current.request++;
      shown.current.detail?.dispose();
      parts.geometry.dispose();
      parts.material.dispose();
      parts.blank.dispose();
    },
    [parts],
  );

  /** Put a year's photographs on show and fetch them at full size. */
  const show = (age: number) => {
    const now = shown.current;
    const { photos } = periods[age];
    now.age = age;
    now.photo = -1;
    now.select = 0;
    now.detail?.dispose();
    now.detail = null;
    parts.material.uniforms.uDetail.value = parts.blank;
    parts.material.uniforms.uDetailReady.value = 0;
    const total = photos.length + echoesFor(photos.length);
    for (let i = 0; i < total; i++) {
      parts.thumb.setXYZ(i, ...thumbPlace(photos[i % photos.length]));
      parts.slot.setXY(i, i < photos.length ? i % DETAIL_COLS : -1, Math.floor(i / DETAIL_COLS));
    }
    parts.thumb.needsUpdate = parts.slot.needsUpdate = true;
    parts.geometry.instanceCount = total;
    const request = ++now.request;
    if (!photos.length) return;
    yearTexture(pack, photos)
      .then((texture) => {
        if (request !== now.request) return texture.dispose();
        now.detail = texture;
        parts.material.uniforms.uDetail.value = texture;
        parts.material.uniforms.uDetailGrid.value.set(DETAIL_COLS, Math.ceil(photos.length / DETAIL_COLS));
      })
      // The small photographs stay; coming back to the year asks again.
      .catch((error) => console.warn(error));
  };

  const pose = useRef<RingPose | null>(null);
  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const T = runtime.transition;
    const s = runtime.store.getState();
    const now = shown.current;
    const reduced = runtime.reducedMotion;
    // Fetch the year as soon as the passage into it begins.
    if (s.mode === "entering" && T.progress < SWAP_POINT && s.focus !== null && (now.age !== s.focus || !now.detail) && now.request >= 0) {
      if (now.age !== s.focus) show(s.focus);
      now.shown = 1;
      runtime.gaze.yaw = runtime.gaze.pitch = now.yaw = now.pitch = 0;
    }
    if (T.progress < SWAP_POINT) return;

    const switching = s.focus !== null && s.focus !== now.age;
    now.shown = clamp(now.shown + ((switching ? -1 : 1) * dt) / (reduced ? 0.15 : SWITCH));
    if (switching && now.shown === 0) {
      show(s.focus!);
      runtime.gaze.yaw = runtime.gaze.pitch = now.yaw = now.pitch = 0;
    }
    // Another photograph waits until the last one has gone back.
    if (now.select === 0 && s.photo !== null) now.photo = s.photo;
    now.select = clamp(now.select + ((s.photo !== null && s.photo === now.photo ? 1 : -1) * dt) / (reduced ? 0.15 : SELECT));
    now.yaw = damp(now.yaw, runtime.gaze.yaw, 5, dt);
    now.pitch = damp(now.pitch, runtime.gaze.pitch, 5, dt);

    const m = momentPhase(T.progress, T.entrySlope);
    const at = MEMBRANE_DISTANCE + 0.06;
    const width = (runtime.layout.sliceWidth * T.sliceScale * at) / T.cover;
    const aspect = size.width / Math.max(1, size.height);
    const count = periods[now.age]?.photos.length ?? 0;
    const sheet = sheetFor(count);
    const p: RingPose = {
      open: smoothstep(0, 1, m.q),
      shown: now.shown,
      select: now.select,
      photo: now.photo,
      hover: -1,
      look: { yaw: now.yaw, pitch: now.pitch },
      clock: reduced ? 0 : runtime.clock,
      aspect,
      fov: FOV,
      rest: MEMBRANE_DISTANCE + MOMENT_DEPTH,
      slice: { z: -at, width, height: width / life.dataset.aspect!, ...sheet },
    };
    pose.current = p;
    runtime.pickPhoto = (x, y) => {
      const camera = state.camera;
      const t = Math.tan((FOV * Math.PI) / 360);
      // The observer sways a little; their gaze and place both follow the camera.
      const dx = camera.position.x - MOMENT_ORIGIN.x;
      const dy = camera.position.y - MOMENT_ORIGIN.y;
      const away = 12;
      return pickInRing(count, buffers, -p.rest, x * t * aspect + dx / away, y * t + dy / away);
    };
    if (s.mode === "inside" && s.photo === null && runtime.pointer.inside) {
      p.hover = runtime.pickPhoto(runtime.pointer.x, runtime.pointer.y) ?? -1;
      document.body.style.cursor = p.hover >= 0 ? "pointer" : "";
    }
    arrangeRing(count, p, buffers);
    parts.place.needsUpdate = parts.look.needsUpdate = true;
    const u = parts.material.uniforms;
    u.uTime.value = runtime.clock;
    if (now.detail) u.uDetailReady.value = damp(u.uDetailReady.value, 1, 4, dt);
  });

  return <mesh geometry={parts.geometry} material={parts.material} frustumCulled={false} raycast={() => null} />;
}
