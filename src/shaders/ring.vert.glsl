// The photographs of one year, placed one by one by the engine (ring.ts).
in vec4 aPlace;  // position, size
in vec4 aLook;   // yaw, pitch, shade, glow
in vec3 aThumb;  // page, column, row
in vec2 aSlot;   // column, row among the year's full-size photographs, or -1

out vec2 vUv;
flat out vec3 vThumb;
flat out vec2 vSlot;
flat out vec2 vLight;

void main() {
  vUv = uv;
  vThumb = aThumb;
  vSlot = aSlot;
  vLight = aLook.zw;
  vec3 p = vec3(position.xy * aPlace.w, 0.0);
  float c = cos(aLook.y), s = sin(aLook.y);
  p = vec3(p.x, p.y * c, p.y * s);
  c = cos(aLook.x); s = sin(aLook.x);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  gl_Position = aPlace.w < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p + aPlace.xyz, 1.0);
}
