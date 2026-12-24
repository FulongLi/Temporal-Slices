// An embedded photograph. In the portrait it takes the colour its cell of
// the face needs while keeping its own light and shade.
precision highp sampler2DArray;

#include <spectral>
#include <photo>

uniform sampler2DArray uThumbs;
uniform float uTime;
uniform float uFront;

in vec2 vUv;
flat in vec3 vThumb;
flat in vec3 vTarget;
flat in vec3 vAverage;
flat in vec3 vLight;
out vec4 fragColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void main() {
  vec3 photo = thumbnail(uThumbs, vThumb, vUv);
  float own = dot(photo, LUMA);
  float relief = clamp(sqrt((own + 0.02) / (dot(vAverage, LUMA) + 0.02)), 0.6, 1.5);
  vec3 want = vTarget * pow(dot(vTarget, LUMA) + 0.02, 0.22) * 1.05;
  vec3 tile = mix(want, photo / (own + 0.02) * dot(want, LUMA), 0.14) * relief;
  vec3 col = mix(photo * 0.8, tile, vLight.x);
  // Seen from the side they are sparks in the glass, dark ones included.
  col = mix(col / (dot(col, LUMA) + 0.12) * 0.8, col, uFront) * vLight.y;
  vec2 e2 = min(vUv, 1.0 - vUv);
  float edge = 1.0 - smoothstep(0.0, 0.16, min(e2.x, e2.y));
  col += spectralPalette(0.3 + vUv.x * 0.2 + uTime * 0.05, 0.6) * edge * vLight.z * 0.7 * vLight.y;
  fragColor = vec4(col, 1.0);
}
