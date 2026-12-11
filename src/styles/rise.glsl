// The Title rising into place. Each layer (layerAt; the base, then each element its stylesheet gives
// `--layer`) eases up `rise` 1080p pixels as a blur of `blur` clears, over `entrance` seconds, `stagger`
// seconds after the one before, from `delay` seconds into the Final. Once all have landed, a light sweeps
// across the Title over `sweep` seconds (0 for none), tinting it toward the accent. Then it holds still.

float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }

void main() {
  vec2 px = pixel();
  vec4 c = vec4(0.0);
  for (int i = 0; i < LAYERS; i++) {
    float e = easeOut((uTime - delay - stagger * float(i)) / entrance);
    vec4 l = layerAt(i, px - vec2(0.0, (1.0 - e) * rise * uUnit), (1.0 - e) * blur * uUnit) * e;
    c = l + c * (1.0 - l.a);
  }
  float landed = delay + entrance + stagger * float(max(LAYERS - 1, 0));
  float s = sweep > 0.0 ? (uTime - landed) / sweep : -1.0;
  if (s > 0.0 && s < 1.0) {
    // A soft band leaning right, crossing the Title's box from left to right.
    float across = (px.x - uRegion.x + (uRegion.y + uRegion.w - px.y) * 0.35) / (uRegion.z + uRegion.w * 0.35);
    float band = exp(-pow((across - mix(-0.1, 1.1, s)) / 0.05, 2.0));
    c.rgb = mix(c.rgb, mix(vec3(1.0), uAccent, 0.6) * c.a, band * 0.85);
  }
  color = c;
}
