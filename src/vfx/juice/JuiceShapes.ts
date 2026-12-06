/**
 * Fragment bodies for the two `Batch` layers the juice uses. They live here so `CombatJuice`
 * reads as behaviour rather than 80 lines of GLSL.
 *
 * Both bodies get the `Batch` varyings for free (see src/vfx/internal/Batch.ts): `vUv`, `vK`
 * (0→1 age), `vAlpha` (base alpha × the batch's linear fade), `vColor` (per-instance) and
 * `vParam2`, the per-instance free knob — which is how ONE batch draws two different shapes and
 * saves a draw call.
 */

/**
 * knob 0 → IMPACT: a white-hot core with four short spikes. Deliberately TIGHTER than
 * VfxSystem's hit flash (which blooms to 1.7 m on a crit): this is the strike itself, so it reads
 * as a small hot point, and the two layers stacked make "hit" legible without either being huge.
 *
 * knob 1 → BLOOM: an expanding ring drawn INSIDE a fixed quad — the radius is a function of the
 * age varying, so an aura that grows costs zero per-frame matrix writes.
 */
export const BURST_FRAG = /* glsl */ `
void main() {
  vec2 p = (vUv - vec2(0.5)) * 2.0;
  float d = length(p);
  if (d > 1.0) discard;
  float k = clamp(vParam2, 0.0, 1.0);

  float core = exp(-pow(d * 3.1, 2.2));
  float ang = atan(p.y, p.x);
  float spikes = pow(abs(cos(ang * 2.0)), 26.0) * exp(-pow(d * 1.5, 1.8));
  float star = core * 1.15 + spikes * 0.8;

  float rr = 0.16 + 0.82 * vK;
  float wave = exp(-pow((d - rr) * 5.2, 2.0));
  float inner = exp(-pow(d * 2.1, 2.0)) * (1.0 - vK * 0.7);
  float bloom = wave * 0.85 + inner;

  float a = mix(star, bloom, k) * vAlpha;
  if (a <= 0.006) discard;
  vec3 col = mix(vColor, vec3(1.0, 0.98, 0.93), core * (1.0 - k) * 0.8);
  col = mix(col, vec3(1.0, 0.87, 0.5), k * 0.4);
  gl_FragColor = vec4(col * (0.85 + 0.8 * a), a);
  #include <colorspace_fragment>
}
`;

/**
 * Charge streaks. `vUv.x` runs along the direction of travel (1 = the head), `vUv.y` across.
 *
 * knob 0 → SPEED LINE: harder edged, brightest at the head, drawn slightly off the ground so it
 * reads around the running hero rather than under his feet.
 * knob 1 → DUST STREAK: soft, denser at the tail, dirt-tinted, lying on the ground.
 */
export const STREAK_FRAG = /* glsl */ `
void main() {
  float across = abs(vUv.y * 2.0 - 1.0);
  float along = vUv.x;
  float k = clamp(vParam2, 0.0, 1.0);
  float line = (1.0 - smoothstep(0.28, 1.0, across)) * smoothstep(0.02, 0.62, along);
  float dust = (1.0 - smoothstep(0.4, 1.0, across)) * (0.28 + 0.72 * (1.0 - along));
  float shape = mix(line, dust, k);
  float a = shape * vAlpha;
  if (a <= 0.005) discard;
  vec3 col = mix(vColor * vec3(1.0, 0.985, 0.93), vColor, k);
  gl_FragColor = vec4(col * (0.8 + 0.75 * a), a);
  #include <colorspace_fragment>
}
`;
