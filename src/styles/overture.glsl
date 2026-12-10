// The Start card. Over the Background, dimmed by `dim` and blurred by `backgroundBlur`, or black with
// `background` false, under a faint drifting light of the accent, the layers (layerAt; the base, then each
// element its stylesheet gives `--layer`: the logo, then each element of the words in the built-in layout)
// rise in from `delay` seconds, one after another, `stagger` seconds apart, each easing up `rise` 1080p pixels
// as a blur of `blur` clears over `entrance` seconds, over a halo of the accent (`glow`). Over the card's last
// `enter` seconds (0 cuts) it hands over to the Take: the layers lift away and fade as they blur, the
// Background comes back, and the Take's first frame (takeAt) grows from `recede` of its size around the
// window's middle as a blur of `takeBlur` clears, so the card's last frame is the Take's first.
// Lengths are in 1080p pixels, times in seconds of the Start card.

float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }
float easeInOut(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float blob(vec2 p, vec2 c, float r) { return exp(-dot(p - c, p - c) / (r * r)); }

void main() {
  vec2 px = pixel();
  float handover = min(enter, uDuration);
  float came = handover > 0.0 ? easeInOut((uTime - (uDuration - handover)) / handover) : 0.0;
  float card = 1.0 - came;

  // The Background, dimmed and blurred while the card shows, with a slow light of the accent drifting over it.
  vec3 c = backgroundAt(px, card * backgroundBlur * uUnit).rgb * mix(1.0, background > 0.5 ? 1.0 - dim : 0.0, card);
  vec2 p = px / uResolution.y, size = uResolution / uResolution.y;
  float drift = blob(p, size * vec2(0.32 + 0.05 * sin(uTime * 0.5), 0.38 + 0.04 * cos(uTime * 0.4)), 0.45)
              + 0.7 * blob(p, size * vec2(0.7 + 0.05 * cos(uTime * 0.45), 0.62 + 0.05 * sin(uTime * 0.35)), 0.4);
  c += uAccent * drift * 0.1 * card;

  // The Take, coming in around the middle of the window.
  vec2 middle = uWindow.xy + uWindow.zw * 0.5;
  float scale = mix(recede, 1.0, came);
  vec4 take = takeAt(middle + (px - middle) / scale, card * takeBlur * uUnit) * came;
  c = take.rgb + c * (1.0 - take.a);

  // The halos, under every layer, then the layers, lifting away as the Take comes in.
  vec2 away = vec2(0.0, came * rise * uUnit);
  for (int i = 0; i < LAYERS; i++) {
    float e = easeOut((uTime - delay - stagger * float(i)) / entrance) * card;
    c += uAccent * layerAt(i, px - vec2(0.0, (1.0 - e) * rise * uUnit) + away, 48.0 * uUnit).a * glow * 0.6 * e;
  }
  for (int i = 0; i < LAYERS; i++) {
    float e = easeOut((uTime - delay - stagger * float(i)) / entrance);
    vec4 l = layerAt(i, px - vec2(0.0, (1.0 - e) * rise * uUnit) + away, ((1.0 - e) + came) * blur * uUnit) * e * card;
    c = l.rgb + c * (1.0 - l.a);
  }
  color = vec4(c, 1.0);
}
