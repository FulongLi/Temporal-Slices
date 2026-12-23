import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, PlaneGeometry, ShaderMaterial, type Mesh } from "three";
import { smoothstep } from "../../engine/math";
import { useLife } from "../runtime";

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** One thread of light running through every year, with a pulse travelling toward the present. */
const fragmentShader = /* glsl */ `
uniform float uTime, uStrength;
varying vec2 vUv;
void main() {
  float x = (vUv.x - 0.5) * 60.0;
  float y = (vUv.y - 0.5) * 2.0 + 0.10 * sin(x * 0.35 + uTime * 0.4) + 0.05 * sin(x * 0.9 - uTime * 0.6);
  float core = exp(-y * y * 2600.0) + 0.18 * exp(-y * y * 90.0);
  float pulse = pow(0.5 + 0.5 * cos(x * 0.42 - uTime * 1.6), 14.0);
  float node = exp(-(x * x * 14.0 + y * y * 130.0));
  float ends = smoothstep(30.0, 8.0, abs(x));
  vec3 tone = mix(vec3(1.0, 0.72, 0.42), vec3(0.45, 0.7, 1.0), smoothstep(-12.0, 12.0, x));
  gl_FragColor = vec4(tone * (core * (0.55 + 1.8 * pulse) + node * 1.6) * ends * uStrength, 1.0);
}`;

export function LifeLine() {
  const { pose } = useLife();
  const mesh = useRef<Mesh>(null);
  const geometry = useMemo(() => new PlaneGeometry(60, 2), []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uTime: { value: 0 }, uStrength: { value: 0 } },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    const strength = smoothstep(0.55, 1, pose.time) * (1 - smoothstep(0, 0.4, pose.open));
    material.uniforms.uStrength.value = strength;
    material.uniforms.uTime.value = pose.still ? 0 : pose.clock;
    if (mesh.current) mesh.current.visible = strength > 0;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} position={[0, -2.72, 0.4]} raycast={() => null} />;
}
