// Every photograph is one instance of a unit square, placed by the layout engine.
in vec4 aPlace;   // position, size
in vec4 aTurn;    // yaw, pitch, portrait tint, glow
in vec2 aLook;    // shade, detail
in vec3 aThumb;   // page, column, row
in vec3 aTarget;  // colour its cell of the portrait wants, linear
in vec3 aAverage; // its own average colour, linear
in vec2 aSlot;    // column, row in the detail texture, or -1

out vec2 vUv;
flat out vec3 vThumb;
flat out vec3 vTarget;
flat out vec3 vAverage;
flat out vec2 vSlot;
flat out vec4 vLight;   // tint, glow, shade, detail
flat out float vPhase;

void main() {
  vUv = uv;
  vThumb = aThumb;
  vTarget = aTarget;
  vAverage = aAverage;
  vSlot = aSlot;
  vLight = vec4(aTurn.zw, aLook);
  vPhase = aTurn.x * 0.35 + aPlace.x * 0.05 + aPlace.y * 0.07;
  vec3 p = vec3(position.xy * aPlace.w, 0.0);
  float c = cos(aTurn.y), s = sin(aTurn.y);
  p = vec3(p.x, p.y * c, p.y * s);
  c = cos(aTurn.x); s = sin(aTurn.x);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  gl_Position = aLook.x < 0.004 || aPlace.w < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + aPlace.xyz, 1.0);
}
