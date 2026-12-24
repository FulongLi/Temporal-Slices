// How slices move. Shared by the glass itself and by whatever is embedded in
// it, so both always move as one medium.
//
// Everything here is measured in *reference slices*, the spacing the motion
// was tuned for (512 to a block). `uUnit` is how many of them one slice
// stands for: 1 in an archive of interpolated slices, about 6 when every
// slice is a year of a life.
//
// Included with `#include <motion>`.

uniform float uTime;
uniform float uUnit;
uniform float uSpacing;      // world distance between reference slices
uniform float uFrontZ;
uniform vec2 uSize;          // slice width, height
uniform float uCursor;       // the present, in slices
uniform float uTravel;       // normalised travel speed, -1..1
uniform vec4 uWaves[4];      // position, strength, width, direction (reference slices)
uniform vec4 uFocus;         // index, amount, previous index, previous amount
uniform vec4 uExtract;       // side, lift, forward (world), yaw, at amount 1
uniform vec2 uFocusScale;    // scale of the current and previous focused slice
uniform vec2 uSeparation;    // gap size, reach (reference slices)
uniform vec3 uEnter;         // ripple, bend (, unused) of the slice being entered
uniform vec3 uNeighbour;     // strength, reach (reference slices), unused

struct Motion {
  float shift;        // along the time axis, in reference slices
  float bow;          // transverse bend, world
  float shear;
  float swell;        // strength of the waves passing here
  float lead;         // where this slice sits in the packets: > 0 ahead, < 0 behind
  float breathe;
  float mine;         // how far this slice is drawn out
  float entering;     // 1 for the slice the passage enters
  float scale;
  float yaw;
  float ripple;
  vec3 extract;
  float disturb;      // spectral disturbance from an extraction nearby
  float disturbSide;
};

Motion motionOf(float s) {
  Motion m = Motion(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, vec3(0.0), 0.0, 0.0);
  // ── Longitudinal displacement (in slices) and transverse bow (world) ──
  for (int k = 0; k < 4; k++) {
    vec4 w = uWaves[k];
    if (w.y <= 0.0) continue;
    float x = (s - w.x) / w.z;
    float g = exp(-x * x);
    m.shift -= w.y * 2.33 * x * g;
    m.bow += w.y * g * 0.034 * w.w;
    m.shear += w.y * x * g * 0.012;
    m.swell += w.y * g;
    m.lead += w.y * g * x * w.w;
  }
  m.breathe = sin(uTime * 0.31 + s * 0.021);
  m.shift += 0.7 * m.breathe;
  m.shift += uTravel * 9.0 * exp(-abs(s - uCursor * uUnit) / 28.0);

  for (int k = 0; k < 2; k++) {
    float f = k == 0 ? uFocus.x : uFocus.z;
    float a = k == 0 ? uFocus.y : uFocus.w;
    if (a <= 0.0) continue;
    float d = s - f * uUnit;
    if (abs(d) < 0.5) {
      m.mine = a;
      m.entering = k == 0 ? 1.0 : 0.0;
      m.scale = k == 0 ? uFocusScale.x : uFocusScale.y;
      m.yaw = uExtract.w * a;
      m.extract = uExtract.xyz * a;
    } else {
      m.shift += sign(d) * uSeparation.x * a * exp(-abs(d) / uSeparation.y);
      float k2 = a * exp(-(abs(d) - 1.0) / uNeighbour.y);
      m.disturb += k2;
      m.disturbSide += k2 * sign(d);
    }
  }
  // The extracted slice is held still, so it stands exactly where the
  // camera expects it (the engine's slicePose).
  m.shift *= 1.0 - m.mine;
  m.bow *= 1.0 - m.mine;
  m.shear *= 1.0 - m.mine;
  m.ripple = m.mine > 0.0 ? uEnter.x : 0.0;
  m.bow += m.mine > 0.0 ? uEnter.y * 0.08 : 0.0;
  return m;
}

float bendAt(vec2 uv, float s, float bow, float ripple) {
  vec2 q = uv * 2.0 - 1.0;
  float across = 1.0 - q.x * q.x;
  float z = bow * across * (1.0 - 0.35 * q.y * q.y);
  z += sin(uTime * 0.23 + s * 0.017 + q.x * 1.3) * 0.01 * across;
  if (ripple > 0.0) {
    float r = length(vec2(q.x * uSize.x / uSize.y, q.y));
    z += ripple * sin(r * 7.0 - uTime * 2.6) * exp(-r * 0.8) * 0.07;
  }
  return z;
}

// Where a point of slice `s` stands: `at` in world units from the slice's
// centre, `uv` the same point across the slice.
vec3 placeOn(Motion m, float s, vec2 at, vec2 uv, out vec3 n) {
  vec3 local = vec3(at, bendAt(uv, s, m.bow, m.ripple));
  // Normal from the bend, by finite differences across the surface.
  vec2 e = vec2(0.02, 0.0);
  float dzx = (bendAt(uv + e.xy, s, m.bow, m.ripple) - bendAt(uv - e.xy, s, m.bow, m.ripple)) / (2.0 * e.x * uSize.x);
  float dzy = (bendAt(uv + e.yx, s, m.bow, m.ripple) - bendAt(uv - e.yx, s, m.bow, m.ripple)) / (2.0 * e.x * uSize.y);
  n = normalize(vec3(-dzx, -dzy, 1.0));
  local *= m.scale;
  float c = cos(m.yaw);
  float sn = sin(m.yaw);
  local = vec3(local.x * c + local.z * sn, local.y, -local.x * sn + local.z * c);
  n = vec3(n.x * c + n.z * sn, n.y, -n.x * sn + n.z * c);
  return local + vec3(m.shear, 0.0, uFrontZ - (s + m.shift) * uSpacing) + m.extract;
}
