// A photograph. In the portrait it takes the colour its cell of the face
// needs while keeping its own light and shade; everywhere else it is itself.
precision highp sampler2DArray;

#include <spectral>

uniform sampler2DArray uThumbs;
uniform sampler2D uDetail;
uniform vec2 uDetailGrid;
uniform float uDetailReady;

in vec2 vUv;
flat in vec3 vThumb;
flat in vec3 vTarget;
flat in vec3 vAverage;
flat in vec2 vSlot;
flat in vec4 vLight;
flat in float vPhase;

out vec4 fragColor;

const float THUMB = 64.0;
const float PAGE = 32.0;

void main() {
  // Mip levels are chosen by hand and held inside the thumbnail, so its
  // neighbours on the page never bleed in.
  vec2 px = vUv * THUMB;
  vec2 dx = dFdx(px), dy = dFdy(px);
  float lod = clamp(0.5 * log2(max(dot(dx, dx), dot(dy, dy))), 0.0, 4.0);
  float inset = 0.5 * exp2(ceil(lod));
  vec2 local = clamp(vec2(px.x, THUMB - px.y), inset, THUMB - inset);
  vec3 photo = textureLod(uThumbs, vec3((vThumb.yz * THUMB + local) / (PAGE * THUMB), vThumb.x), lod).rgb;

  if (vLight.w > 0.0 && vSlot.x >= 0.0) {
    vec2 at = (vSlot + clamp(vec2(vUv.x, 1.0 - vUv.y), 0.004, 0.996)) / uDetailGrid;
    vec3 fine = textureGrad(uDetail, at, dFdx(vUv) / uDetailGrid, dFdy(vUv) / uDetailGrid).rgb;
    photo = mix(photo, fine, vLight.w * uDetailReady);
  }

  // Portrait: the cell's colour, modulated by the photograph's own contrast.
  float own = dot(photo, vec3(0.2126, 0.7152, 0.0722));
  float mean = dot(vAverage, vec3(0.2126, 0.7152, 0.0722));
  float relief = clamp(pow((own + 0.02) / (mean + 0.02), 0.62), 0.45, 1.7);
  // Deepen the face a little: mosaics flatten contrast.
  vec3 want = vTarget * pow(dot(vTarget, vec3(0.2126, 0.7152, 0.0722)) + 0.02, 0.32) * 1.05;
  vec3 hue = photo / (own + 0.02) * dot(want, vec3(0.2126, 0.7152, 0.0722));
  vec3 tile = mix(want, hue, 0.2) * relief;
  vec3 col = mix(photo, tile, vLight.x) * vLight.z;

  // A thin bright edge, iridescent while the photograph moves or is pointed at.
  vec2 e2 = min(vUv, 1.0 - vUv);
  float e = min(e2.x, e2.y);
  float edge = 1.0 - smoothstep(0.0, max(fwidth(e) * 1.6, 0.012), e);
  vec3 film = spectralPalette(vPhase + vUv.x * 0.25 + vUv.y * 0.15, 0.6);
  col += film * vLight.y * (0.22 + edge * 1.6) * min(vLight.z * 1.5, 1.0);
  col += vec3(0.8, 0.88, 1.0) * edge * 0.1 * vLight.w * vLight.z;

  fragColor = vec4(col, 1.0);
}
