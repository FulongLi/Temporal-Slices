import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  CanvasTexture,
  Color,
  DataArrayTexture,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  type Texture,
} from "three";
import { damp } from "../../engine/math";
import { withSpectral } from "../../volume/SpectralLook";
import { PAGE, THUMB, type LifePack } from "../pack";
import { useLife } from "../runtime";
import fragmentShader from "./photo.frag.glsl?raw";
import vertexShader from "./photo.vert.glsl?raw";

/** Photographs across the detail texture. */
const DETAIL_COLS = 8;

function thumbTexture(pack: LifePack) {
  const side = PAGE * THUMB;
  const data = new Uint8Array(side * side * 4 * pack.thumbs.length);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  pack.thumbs.forEach((page, i) => {
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(page, 0, 0);
    data.set(ctx.getImageData(0, 0, side, side).data, i * side * side * 4);
  });
  const texture = new DataArrayTexture(data, side, side, pack.thumbs.length);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Full-size photographs of one year, side by side in one texture. */
async function detailTexture(pack: LifePack, photos: number[]) {
  const canvas = document.createElement("canvas");
  canvas.width = DETAIL_COLS * pack.cell;
  canvas.height = Math.ceil(photos.length / DETAIL_COLS) * pack.cell;
  const ctx = canvas.getContext("2d")!;
  await Promise.all(
    photos.map((photo, k) =>
      pack.draw(ctx, photo, (k % DETAIL_COLS) * pack.cell, Math.floor(k / DETAIL_COLS) * pack.cell, pack.cell),
    ),
  );
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  return texture;
}

/** Every photograph of a life in one instanced draw call. */
export function PhotoField() {
  const runtime = useLife();
  const { pack, tiles, buffers } = runtime;

  const { geometry, dynamic } = useMemo(() => {
    const plane = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute("position", plane.getAttribute("position"));
    g.setAttribute("uv", plane.getAttribute("uv"));
    g.instanceCount = tiles.count;
    const thumb = new Float32Array(tiles.count * 3);
    const slot = new Float32Array(tiles.count * 2);
    const target = new Float32Array(tiles.count * 3);
    const average = new Float32Array(tiles.count * 3);
    const color = new Color();
    for (let i = 0; i < tiles.count; i++) {
      const photo = tiles.photo[i];
      const order = tiles.order[i];
      const k = photo % (PAGE * PAGE);
      thumb.set([Math.floor(photo / (PAGE * PAGE)), k % PAGE, Math.floor(k / PAGE)], i * 3);
      slot.set(order < 0 ? [-1, -1] : [order % DETAIL_COLS, Math.floor(order / DETAIL_COLS)], i * 2);
      color.setRGB(tiles.target[i * 3], tiles.target[i * 3 + 1], tiles.target[i * 3 + 2], SRGBColorSpace).toArray(target, i * 3);
      const [r, gr, b] = pack.average[photo];
      color.setRGB(r / 255, gr / 255, b / 255, SRGBColorSpace).toArray(average, i * 3);
    }
    g.setAttribute("aThumb", new InstancedBufferAttribute(thumb, 3));
    g.setAttribute("aSlot", new InstancedBufferAttribute(slot, 2));
    g.setAttribute("aTarget", new InstancedBufferAttribute(target, 3));
    g.setAttribute("aAverage", new InstancedBufferAttribute(average, 3));
    const moving = [
      ["aPlace", new InstancedBufferAttribute(buffers.place, 4)],
      ["aTurn", new InstancedBufferAttribute(buffers.turn, 4)],
      ["aLook", new InstancedBufferAttribute(buffers.look, 2)],
    ] as const;
    for (const [name, attribute] of moving) g.setAttribute(name, attribute.setUsage(DynamicDrawUsage));
    return { geometry: g, dynamic: moving.map(([, attribute]) => attribute) };
  }, [tiles, buffers, pack]);

  const thumbs = useMemo(() => thumbTexture(pack), [pack]);
  const blank = useMemo(() => {
    const t = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader: withSpectral(fragmentShader),
        side: DoubleSide,
        uniforms: {
          uThumbs: { value: thumbs },
          uDetail: { value: blank as Texture },
          uDetailGrid: { value: new Vector2(DETAIL_COLS, 1) },
          uDetailReady: { value: 0 },
        },
      }),
    [thumbs, blank],
  );
  const detail = useRef<{ age: number; texture: Texture | null; failed?: boolean }>({ age: -1, texture: null });
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      thumbs.dispose();
      blank.dispose();
      detail.current.texture?.dispose();
      detail.current = { age: -1, texture: null };
    },
    [geometry, material, thumbs, blank],
  );

  useFrame((state, dt) => {
    runtime.update(dt, state.size.width / Math.max(1, state.size.height));
    for (const attribute of dynamic) attribute.needsUpdate = true;

    // Full-size photographs for the year that is opening.
    const { open, openAge } = runtime.pose;
    const u = material.uniforms;
    if (open === 0 && detail.current.failed) detail.current = { age: -1, texture: null };
    if (open > 0 && detail.current.age !== openAge) {
      detail.current.texture?.dispose();
      const wanted: typeof detail.current = { age: openAge, texture: null };
      detail.current = wanted;
      u.uDetail.value = blank;
      u.uDetailReady.value = 0;
      const photos = pack.years[openAge];
      detailTexture(pack, photos)
        .then((texture) => {
          if (detail.current !== wanted) return texture.dispose();
          wanted.texture = texture;
          u.uDetail.value = texture;
          u.uDetailGrid.value.set(DETAIL_COLS, Math.ceil(photos.length / DETAIL_COLS));
        })
        .catch((error) => {
          console.warn(error);
          // The thumbnails stay; opening the year again asks once more.
          wanted.failed = true;
        });
    }
    if (detail.current.texture) u.uDetailReady.value = damp(u.uDetailReady.value, 1, 4, dt);
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
