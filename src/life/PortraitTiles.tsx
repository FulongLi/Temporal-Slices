import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  Color,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
} from "three";
import { SWAP_POINT } from "../engine";
import { FOV } from "../scene/constants";
import { useRuntime } from "../scene/runtime";
import fragmentShader from "../shaders/embedded.frag.glsl?raw";
import vertexShader from "../shaders/embedded.vert.glsl?raw";
import { withSpectral } from "../volume/SpectralLook";
import type { LifeArchive } from "./archive";
import { GATHER, portraitView } from "./engine/portrait";
import { thumbPlace, thumbTexture } from "./textures";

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
    g.setAttribute("aYear", new InstancedBufferAttribute(Float32Array.from(tiles.year), 1));
    g.setAttribute("aCell", new InstancedBufferAttribute(tiles.cell, 3));
    g.setAttribute("aThumb", new InstancedBufferAttribute(thumb, 3));
    g.setAttribute("aTarget", new InstancedBufferAttribute(target, 3));
    g.setAttribute("aAverage", new InstancedBufferAttribute(average, 3));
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
          uPortrait: { value: new Vector2(10, 4) },
          uGathered: { value: (layout.depth * GATHER) / 2 },
          uFront: { value: 0 },
        },
      }),
    [volume, thumbs, layout],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      thumbs.dispose();
    },
    [geometry, material, thumbs],
  );

  useFrame(() => {
    const view = portraitView(layout, FOV, viewport.width / Math.max(1, viewport.height));
    life.portraitHeight = view.height;
    material.uniforms.uPortrait.value.set(view.eye, view.height);
    material.uniforms.uFront.value = runtime.front;
    material.visible = runtime.transition.progress < SWAP_POINT;
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
