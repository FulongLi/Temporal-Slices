precision highp sampler2DArray;

#include <spectral>
#include <photo>

uniform sampler2DArray uThumbs;
uniform sampler2D uDetail;
uniform vec2 uDetailGrid;
uniform float uDetailReady;
uniform float uTime;

in vec2 vUv;
flat in vec3 vThumb;
flat in vec2 vSlot;
flat in vec2 vLight;  // shade, glow
out vec4 fragColor;

void main() {
  vec3 photo = thumbnail(uThumbs, vThumb, vUv);
  if (vSlot.x >= 0.0) {
    vec2 at = (vSlot + clamp(vec2(vUv.x, 1.0 - vUv.y), 0.004, 0.996)) / uDetailGrid;
    photo = mix(photo, textureGrad(uDetail, at, dFdx(vUv) / uDetailGrid, dFdy(vUv) / uDetailGrid).rgb, uDetailReady);
  }
  // Below the level at which the scene, lit for glass, begins to bloom.
  photo = photo * 0.94;
  vec2 e2 = min(vUv, 1.0 - vUv);
  float e = min(e2.x, e2.y);
  float edge = 1.0 - smoothstep(0.0, max(fwidth(e) * 1.6, 0.01), e);
  vec3 film = spectralPalette(0.3 + vUv.x * 0.3 + vUv.y * 0.2 + uTime * 0.04, 0.6);
  vec3 col = photo * vLight.x + film * (edge * (0.3 + vLight.y * 2.0) + vLight.y * 0.15) * vLight.x;
  fragColor = vec4(col, 1.0);
}
