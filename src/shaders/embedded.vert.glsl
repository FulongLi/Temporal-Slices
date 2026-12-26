// Photographs embedded in the glass. Seen from the side they lie together on
// the face of the first slice, as the block's cover: one portrait. Turned to
// the front, each goes back along the line of sight into the slice of its
// year, so the portrait stays the same. Travel on from the first slice and
// the cover comes apart: every photograph sinks into its year. At the end of
// the block they come out of their years and make the portrait once more,
// before the last slices.

#include <motion>

in float aYear;
in vec3 aCell;     // x, y, size in fractions of the portrait's height (loose ones: of the slice's)
in vec3 aThumb;    // page, column, row
in vec3 aTarget;   // colour its cell of the portrait wants, linear
in vec3 aAverage;  // its own average colour, linear
in float aLoose;   // 1 when it is not part of the portrait

uniform float uCount;
uniform float uIntro;
uniform float uDim;
uniform vec2 uHover;
uniform float uFogDensity;
uniform vec3 uEye;          // where the lines of sight start
uniform float uCoverHeight; // of the portrait, on the first slice
uniform float uFront;     // 0..1 facing the block's front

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
  float z = uFrontZ - (s + m.shift) * uSpacing + 0.006;
  float focusAny = max(uFocus.y, uFocus.w);
  float appear = clamp((uIntro * (uCount + 90.0) - (uCount - 1.0 - s)) / 90.0, 0.0, 1.0);
  // The cover opens within the first years, one photograph after another.
  float turn = 0.5 * fract(sin(dot(aCell.xy, vec2(127.1, 311.7))) * 43758.5453);
  float open = smoothstep(turn, turn + 0.5, uCursor * uUnit / 12.0) * (1.0 - uFront);
  float last = uCount - 1.0;
  float close = smoothstep(turn, turn + 0.5, 1.0 - (last - uCursor * uUnit) / 12.0) * (1.0 - uFront);
  // While one slice is examined, nothing may stand in front of it.
  float present = appear * (1.0 - uDim) * (1.0 - smoothstep(0.0, 0.5, focusAny)) * (1.0 - open * (1.0 - close));
  // The loose ones would only clutter the cover.
  present *= mix(1.0, uFront, aLoose);

  // On the cover, riding on the first slice.
  vec2 cell = aCell.xy + position.xy * (aCell.z * 1.03 + 0.005) * present;
  vec2 at = cell * mix(uCoverHeight, uSize.y, aLoose);
  vec3 n;
  vec3 p = placeOn(motionOf(0.0), 0.0, at, at / uSize + 0.5, n);
  p.z += 0.02;
  // In its own slice: near the front along the line of sight, otherwise straight in.
  vec3 ray = p - uEye;
  vec3 seen = uEye + ray * ((z - uEye.z) / min(ray.z, -1e-3));
  p = mix(p, mix(seen, vec3(at, z), aLoose), smoothstep(0.65, 1.0, uFront));
  p.z = mix(p.z, z, open);
  if (close > 0.0) {
    // Before the years just passed, whose glass has not yet faded.
    float stand = max(0.0, last - 26.0);
    p = mix(p, placeOn(motionOf(stand), stand, at, at / uSize + 0.5, n) + vec3(0.0, 0.0, 0.02), close);
  }

  vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;

  float hover = abs(aYear - uHover.x) < 0.5 ? uHover.y * uFront : 0.0;
  float fog = exp(-pow(uFogDensity * max(-view.z, 0.0) * 0.4, 2.0));
  float light = (1.0 - 0.45 * uHover.y * uFront) * mix(1.0, 0.3, aLoose);
  light = mix(light, 1.25, hover);
  vLight = vec3(1.0 - aLoose, light * fog * present, hover + min(m.swell * 0.12, 0.4));
  if (present < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
