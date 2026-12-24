// Photographs embedded in the glass, each in the slice of its year. They
// move exactly as the slice does (see temporal-motion.glsl), and lie on the
// lines of sight that make them one portrait when seen from the front.

#include <motion>

in float aYear;
in vec3 aCell;     // x, y, size in fractions of the portrait's height
in vec3 aThumb;    // page, column, row
in vec3 aTarget;   // colour its cell of the portrait wants, linear
in vec3 aAverage;  // its own average colour, linear
in float aLoose;   // 1 when it is not part of the portrait

uniform float uCount;
uniform float uIntro;
uniform float uGhost;
uniform float uDim;
uniform vec2 uHover;
uniform float uFogDensity;
uniform vec2 uPortrait;   // eye distance, height at the centre of the block
uniform float uGathered;  // half the block's depth once gathered
uniform float uFront;     // 0..1 facing the portrait

out vec2 vUv;
flat out vec3 vThumb;
flat out vec3 vTarget;
flat out vec3 vAverage;
flat out vec3 vLight;     // portrait tint, light, glow

void main() {
  float s = aYear * uUnit;
  vUv = uv;
  vThumb = aThumb;
  vTarget = aTarget;
  vAverage = aAverage;

  Motion m = motionOf(s);
  float z = uGathered * (1.0 - 2.0 * s / (uCount - 1.0));
  float k = uPortrait.y * (uPortrait.x - z) / uPortrait.x;
  float size = aCell.z * k * 1.03 + mix(0.022, 0.03, uFront);
  vec2 centre = aCell.xy * k;

  float d = s - uCursor * uUnit;
  float focusAny = max(uFocus.y, uFocus.w);
  float past = d < 0.0 ? mix(mix(uGhost, 1.0, smoothstep(-26.0, -0.5, d)), 1.0, uFront) : 1.0;
  float appear = clamp((uIntro * (uCount + 90.0) - (uCount - 1.0 - s)) / 90.0, 0.0, 1.0);
  float present = smoothstep(0.0, 0.3, past) * appear * (1.0 - uDim);
  // While one slice is examined, nothing may stand in front of it.
  present *= 1.0 - smoothstep(0.0, 0.5, focusAny);
  size *= present;

  vec3 n;
  vec2 at = centre + position.xy * size;
  vec3 p = placeOn(m, s, at, at / uSize + 0.5, n);
  p.z += 0.006;
  vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;

  float hover = abs(aYear - uHover.x) < 0.5 ? uHover.y : 0.0;
  float fog = exp(-pow(uFogDensity * max(-view.z, 0.0) * (1.0 - 0.6 * uFront), 2.0));
  float light = mix(0.62, 1.0, uFront) * (1.0 - 0.45 * uHover.y * uFront) * mix(1.0, mix(0.55, 0.3, uFront), aLoose);
  light = mix(light, 1.25, hover);
  vLight = vec3((1.0 - aLoose) * mix(0.75, 1.0, uFront), light * fog * present, hover + min(m.swell * 0.12, 0.4));
  if (size < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
