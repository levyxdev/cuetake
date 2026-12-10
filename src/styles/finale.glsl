// The End card. The Take's held last frame (takeAt) leaves over `exit` seconds (0 cuts), shrinking to
// `recede` of its size around the window's middle as it blurs by `takeBlur` and fades, while the Background
// dims by `dim` and blurs by `backgroundBlur`, or goes to black with `background` false, and a faint light
// of the accent drifts over it. From `delay` seconds the layers (layerAt; the base, then each element its
// stylesheet gives `--layer`: the logo, then each element of the words in the built-in layout) rise in one
// after another, `stagger` seconds apart, each easing up `rise` 1080p pixels as a blur of `blur` clears over
// `entrance` seconds, over a halo of the accent (`glow`) that swells by `breathe` once they have landed. Once
// the last layer, the call to action in the built-in layout, has landed, a light sweeps across it over
// `sweep` seconds (0 for none). Lengths are in 1080p pixels, times in seconds of the End card.

float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }
float easeInOut(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float blob(vec2 p, vec2 c, float r) { return exp(-dot(p - c, p - c) / (r * r)); }

void main() {
  vec2 px = pixel();
  float gone = exit > 0.0 ? easeInOut(uTime / exit) : 1.0;

  // The Background, dimmed and blurred as the Take leaves, with a slow light of the accent drifting over it.
  vec3 c = backgroundAt(px, gone * backgroundBlur * uUnit).rgb * mix(1.0, background > 0.5 ? 1.0 - dim : 0.0, gone);
  vec2 p = px / uResolution.y, size = uResolution / uResolution.y;
  float drift = blob(p, size * vec2(0.32 + 0.05 * sin(uTime * 0.5), 0.38 + 0.04 * cos(uTime * 0.4)), 0.45)
              + 0.7 * blob(p, size * vec2(0.7 + 0.05 * cos(uTime * 0.45), 0.62 + 0.05 * sin(uTime * 0.35)), 0.4);
  c += uAccent * drift * 0.1 * gone;

  // The Take, receding around the middle of the window.
  vec2 middle = uWindow.xy + uWindow.zw * 0.5;
  float scale = mix(1.0, recede, gone);
  vec4 take = takeAt(middle + (px - middle) / scale, gone * takeBlur * uUnit) * (1.0 - gone);
  c = take.rgb + c * (1.0 - take.a);

  // The halos, under every layer, then the layers.
  float landed = delay + entrance + stagger * float(max(LAYERS - 1, 0));
  float breath = 1.0 + breathe * easeOut(uTime - landed) * 0.5 * (1.0 - cos(6.2831853 * max(uTime - landed, 0.0) / 3.5));
  for (int i = 0; i < LAYERS; i++) {
    float e = easeOut((uTime - delay - stagger * float(i)) / entrance);
    c += uAccent * layerAt(i, px - vec2(0.0, (1.0 - e) * rise * uUnit), 48.0 * uUnit).a * glow * 0.6 * e * breath;
  }
  for (int i = 0; i < LAYERS; i++) {
    float start = delay + stagger * float(i), e = easeOut((uTime - start) / entrance);
    vec4 l = layerAt(i, px - vec2(0.0, (1.0 - e) * rise * uUnit), (1.0 - e) * blur * uUnit) * e;
    if (i == LAYERS - 1 && sweep > 0.0) {
      // Once the last layer has landed, a light leaning right crosses its box.
      float s = (uTime - start - entrance) / sweep;
      vec4 box = uLayerBox[i];
      float across = (px.x - box.x + (box.y + box.w - px.y) * 0.5) / (box.z + box.w * 0.5);
      float band = s > 0.0 && s < 1.0 ? exp(-pow((across - mix(-0.2, 1.2, s)) / 0.08, 2.0)) : 0.0;
      l.rgb = mix(l.rgb, vec3(l.a), band * 0.75);
    }
    c = l.rgb + c * (1.0 - l.a);
  }
  color = vec4(c, 1.0);
}
