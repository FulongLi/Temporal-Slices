// Sampling one photograph out of a page of thumbnails. Mip levels are chosen
// by hand and held inside the thumbnail, so its neighbours never bleed in.
const float THUMB = 64.0;
const float PAGE = 32.0;

vec3 thumbnail(sampler2DArray pages, vec3 place, vec2 uv) {
  vec2 px = uv * THUMB;
  vec2 dx = dFdx(px), dy = dFdy(px);
  float lod = clamp(0.5 * log2(max(dot(dx, dx), dot(dy, dy))), 0.0, 4.0);
  float inset = 0.5 * exp2(ceil(lod));
  vec2 local = clamp(vec2(px.x, THUMB - px.y), inset, THUMB - inset);
  return textureLod(pages, vec3((place.yz * THUMB + local) / (PAGE * THUMB), place.x), lod).rgb;
}
