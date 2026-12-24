import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  Color,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import { SWAP_POINT, vec3 } from "../engine";
import { FOV } from "../scene/constants";
import { useRuntime } from "../scene/runtime";
import fragmentShader from "../shaders/embedded.frag.glsl?raw";
import vertexShader from "../shaders/embedded.vert.glsl?raw";
import { withSpectral } from "../volume/SpectralLook";
import type { LifeArchive } from "./archive";
import { portraitView, standAt } from "./engine/portrait";
import { thumbPlace, thumbTexture } from "./textures";

/** How quickly the portrait turns after the observer. It lags a little, so moving shears the years apart and stopping closes them. */
const FOLLOW = 4;

/** The photographs embedded in the block, in one draw call, sharing the glass's own uniforms. */
export function PortraitTiles({ life, volume }: { life: LifeArchive; volume: ShaderMaterial }) {
  const runtime = useRuntime();
  const { layout } = runtime;
  const { tiles, pack } = life;
  const viewport = useThree((s) => s.size);

  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute("position", plane.getAttribute("position"));
    g.setAttribute("uv", plane.getAttribute("uv"));
    g.instanceCount = tiles.count;
    const thumb = new Float32Array(tiles.count * 3);
    const target = new Float32Array(tiles.count * 3);
    const average = new Float32Array(tiles.count * 3);
    const color = new Color();
    for (let i = 0; i < tiles.count; i++) {
      thumb.set(thumbPlace(tiles.photo[i]), i * 3);
      color.setRGB(tiles.target[i * 3], tiles.target[i * 3 + 1], tiles.target[i * 3 + 2], SRGBColorSpace).toArray(target, i * 3);
      const [r, gr, b] = pack.average[tiles.photo[i]];
      color.setRGB(r / 255, gr / 255, b / 255, SRGBColorSpace).toArray(average, i * 3);
    }
    g.setAttribute("aYear", new InstancedBufferAttribute(Float32Array.from(tiles.year), 1).setUsage(DynamicDrawUsage));
    g.setAttribute("aCell", new InstancedBufferAttribute(tiles.cell, 3));
    g.setAttribute("aThumb", new InstancedBufferAttribute(thumb, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("aTarget", new InstancedBufferAttribute(target, 3));
    g.setAttribute("aAverage", new InstancedBufferAttribute(average, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("aLoose", new InstancedBufferAttribute(Float32Array.from({ length: tiles.count }, (_, i) => +(i >= tiles.portrait)), 1));
    return g;
  }, [tiles, pack]);
  const thumbs = useMemo(() => thumbTexture(pack), [pack]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: withSpectral(vertexShader),
        fragmentShader: withSpectral(fragmentShader),
        uniforms: {
          // The same uniform objects as the glass, so both move and dim together.
          ...volume.uniforms,
          uThumbs: { value: thumbs },
          uEye: { value: new Vector3() },
          uCentre: { value: new Vector3() },
          uRight: { value: new Vector3() },
          uUp: { value: new Vector3() },
          uHeight: { value: 1 },
          uFront: { value: 0 },
        },
      }),
    [volume, thumbs],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const eye = useRef<Vector3 | null>(null);
  const color = useMemo(() => new Color(), []);
  useFrame(({ camera }, rawDt) => {
    material.visible = runtime.transition.progress < SWAP_POINT;
    if (!material.visible) return;
    const from = eye.current ?? (eye.current = camera.position.clone());
    from.lerp(camera.position, runtime.reducedMotion ? 1 : 1 - Math.exp(-FOLLOW * Math.min(rawDt, 0.1)));
    const cursor = runtime.navigation.position;
    const { front } = runtime;
    const view = portraitView(layout, FOV, viewport.width / Math.max(1, viewport.height));
    const stand = (life.stand = standAt(layout, vec3(from.x, from.y, from.z), layout.observer(cursor).target, front, view));

    if (life.fit(layout, front, Math.max(0, Math.round(cursor)))) {
      const slice = geometry.getAttribute("aYear") as InstancedBufferAttribute;
      const thumb = geometry.getAttribute("aThumb") as InstancedBufferAttribute;
      const average = geometry.getAttribute("aAverage") as InstancedBufferAttribute;
      for (let i = 0; i < tiles.portrait; i++) {
        if (slice.array[i] === tiles.year[i]) continue;
        slice.array[i] = tiles.year[i];
        const photo = tiles.photo[i];
        thumb.setXYZ(i, ...thumbPlace(photo));
        const [r, g, b] = pack.average[photo];
        color.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace).toArray(average.array, i * 3);
      }
      slice.needsUpdate = thumb.needsUpdate = average.needsUpdate = true;
    }
    const u = material.uniforms;
    u.uEye.value.copy(stand.eye);
    u.uCentre.value.copy(stand.centre);
    u.uRight.value.copy(stand.right);
    u.uUp.value.copy(stand.up);
    u.uHeight.value = stand.height;
    u.uFront.value = front;
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
