import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";
import { useState } from "react";
import { NoToneMapping } from "three";
import { Dust } from "../../scene/Dust";
import { EYE, FOV } from "../engine/layout";
import { LifeContext, type LifeRuntime } from "../runtime";
import { LifeLine } from "./LifeLine";
import { PhotoField } from "./PhotoField";

const BACKGROUND = "#030407";

export function LifeScene({ runtime }: { runtime: LifeRuntime }) {
  const sharpest = Math.min(2, window.devicePixelRatio || 1);
  const [dpr, setDpr] = useState(Math.min(1.5, sharpest));
  return (
    <Canvas
      className="life-canvas"
      dpr={dpr}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: NoToneMapping }}
      camera={{ fov: FOV, near: 0.1, far: 120, position: [0, 0, EYE] }}
      aria-hidden="true"
    >
      <LifeContext.Provider value={runtime}>
        <PerformanceMonitor
          onDecline={() => setDpr((d) => Math.max(0.75, d - 0.25))}
          onIncline={() => setDpr((d) => Math.min(sharpest, d + 0.25))}
          flipflops={4}
          onFallback={() => setDpr(1)}
        />
        <color attach="background" args={[BACKGROUND]} />
        <PhotoField />
        <LifeLine />
        <Dust count={500} box={[34, 18, 40]} color="#9db8e8" size={0.7} fog={0.02} speed={runtime.pose.still ? 0 : 0.6} />
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.5} luminanceThreshold={0.85} luminanceSmoothing={0.3} radius={0.7} />
          <Vignette offset={0.25} darkness={0.7} />
          <Noise premultiply opacity={0.25} blendFunction={BlendFunction.SCREEN} />
        </EffectComposer>
      </LifeContext.Provider>
    </Canvas>
  );
}
