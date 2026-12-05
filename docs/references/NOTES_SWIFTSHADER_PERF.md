# SwiftShader Performance Dossier — THREE.js r169 @ 1280×720 in headless Chromium

**Scope.** Hard-numbers optimization notes for our project (Three.js `^0.169.0`, see `package.json`) when it is rendered by **SwiftShader** (Chromium's CPU rasterizer) inside **headless Chromium** at 1280×720, while CDP screencasts the output. Hard requirement: **≥10 FPS** sustained in playtests.

**Status legend.** Every claim below is either **[CITED]** (quoted/paraphrased from the source URL given inline, all URLs fetched and verified 2026-12-05) or **[HEURISTIC]** (engineering judgment, clearly labeled; no published number exists). Arithmetic labeled **[MATH]** is exact arithmetic, not measurement.

**Our current baseline (code inspected 2026-12-05):**
- `src/core/Game.ts:34-42` — `WebGLRenderer({ antialias: ?aa=1, powerPreference:'high-performance', preserveDrawingBuffer: true, stencil:false })`, `setPixelRatio(Math.min(devicePixelRatio,1))`, `setSize(w,h,false)`, rAF loop at `Game.ts:57-70`.
- `src/world/World.ts:22-38` — `FogExp2(0.0055)`, 1× `DirectionalLight` + 1× `HemisphereLight`, skydome = `MeshBasicMaterial` `BackSide`, `fog:false` (already correct).
- Materials in whole of `src/`: only `MeshLambertMaterial` ×3, `MeshBasicMaterial` ×1. Zero textures. Zero shadows. 4 `new THREE.Mesh` total (placeholder stage 3/3a).
- `tools/boot_check.cjs` uses Playwright `page.screenshot()` (CDP `Page.captureScreenshot`, compositor-side capture).

---

## 0. Why SwiftShader changes every rule

SwiftShader is "a high-performance CPU-based implementation of the Vulkan 1.3 graphics API" and Chromium layers OpenGL ES on top of it via ANGLE ("SwANGLE"):
- SwiftShader README: https://swiftshader.googlesource.com/SwiftShader/+/refs/heads/master/README.md — "high-performance CPU-based implementation", "ANGLE ... layered implementation of OpenGL ES 3.1 (aka. 'SwANGLE')" [CITED]
- ANGLE README: https://github.com/google/angle#readme — ANGLE "provides translation from OpenGL ES 2.0, 3.0 and 3.1 to Vulkan, Direct3D ..." [CITED]
- **Headless forces it on us**: the Chromium switch doc for `--enable-gpu` states verbatim: *"Headless uses swiftshader by default for consistency across headless environments."* — https://peter.sh/experiments/chromium-command-line-switches/ (entry `--enable-gpu`) [CITED]

Consequences (all consequences are [HEURISTIC] but rest directly on the "it's all CPU code" fact [CITED]):
1. There is **no VRAM** and no GPU parallelism. Pixel shading, depth testing, blending and texture filtering are ordinary CPU instructions executing on the **same cores the JS game loop, Blink, and the CDP JPEG encoder run on**.
2. The pipeline scales with **pixels × per-pixel cost**, exactly the same scaling law as a GPU — but with ~2 orders of magnitude less parallelism. A 1280×720 frame is 921,600 pixels [MATH]; at 10 FPS that's 9.2M shaded-pixels/sec of budget before doing anything else, on maybe 1-4 cores shared with everything.
3. Per-frame fixed costs (draw-call validation, state changes, JS scene-graph traversal, buffer uploads, frame copy) land on CPU where they used to hide behind GPU async.

Resolution math baseline [MATH]: `1280×720 = 921,600 px`; RGBA color buffer = `1280×720×4 B = 3.52 MiB`; +depth (assume 32-bit, per MDN "assume depth/stencil rounded up to four bytes") = **+3.52 MiB** → every full-screen write pass touches ~7 MiB of CPU RAM.

---

## 1. Draw calls & state changes under software rasterization

**Why batching still wins even when tri-count is fine.**
- three.js manual, *Optimize Lots of Objects* — *"Every Mesh you create and three.js represents 1 or more requests by the system to draw something. Drawing 2 things has more overhead than drawing 1 even if the results are the same so one way to optimize is to merge meshes."* — https://threejs.org/manual/en/optimize-lots-of-objects/ (verified via `raw.githubusercontent.com/mrdoob/three.js/r169/manual/en/optimize-lots-of-objects.html`) [CITED]
- MDN WebGL Best Practices, *Batch draw calls* — *"'Batching' draw calls into fewer, larger draw calls will generally improve performance. If you have 1000 sprites to paint, try to do it as a single `drawArrays()` or `drawElements()` call."* — https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices [CITED]
- [HEURISTIC] On a real GPU a draw call costs ~µs of driver submit that overlaps GPU work. Under ANGLE→SwiftShader each call's vertex transform + rasterization happens **synchronously on CPU**, so driver/validation overhead *and* raster setup both scale with calls with nowhere to hide. For our low-poly scene tri count is never the problem — **call count and per-call state churn are**.

**Batch by material, because three.js sorts by it anyway.**
- three.js r169 `WebGLRenderLists.js` `painterSortStable`: opaque list sorted by `groupOrder → renderOrder → material.id → z` (z ascending = front-to-back); transparent uses `reversePainterSortStable` (z descending = back-to-front) — https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLRenderLists.js [CITED]
  → Same-`Material` **instances** are already grouped consecutively by the renderer. Consequence: **share one material instance across everything that can share it**; each visually-unique parameter set should be a distinct `Material` object only when actually needed. `renderer.sortObjects` default `true` — https://github.com/mrdoob/three.js/blob/r169/src/renderers/WebGLRenderer.js (line 137) and docs https://threejs.org/docs/#api/en/renderers/WebGLRenderer (`sortObjects`) [CITED].
- Uniform/texture state changes between consecutive draws force re-uploads and rebinds; MDN best practices, *Batch draw calls*: *"Since you need to split draw call batches to change textures, texture atlasing lets you combine more draw calls into fewer, bigger batches."* [CITED]

**Merged `BufferGeometry` + baked vertex colors vs `InstancedMesh` — tradeoff for our scene:**
- Merge path: `BufferGeometryUtils.mergeGeometries(geometries)` (requires consistent attributes across inputs, indexed-or-not must match) — https://github.com/mrdoob/three.js/blob/r169/examples/jsm/utils/BufferGeometryUtils.js [CITED]. Bake per-prop tint into the `color` attribute + `material.vertexColors = true` to kill the per-instance color problem for free. Vertex colors also carry baked AO (see §4).
- Instance path: `InstancedMesh` — `instanceMatrix` is one upload; **`instanceMatrix.needsUpdate = true` is only needed after `setMatrixAt`**, and *"You may need to recompute the bounding sphere if an instance is transformed via .setMatrixAt()"* — https://threejs.org/docs/#api/en/objects/InstancedMesh [CITED].
- Decision rule for us [HEURISTIC, but grounded in the frustum-culling note just cited]:
  - **Static, never picked, one material → merge** (terrain already merged; trees/rocks/fences/wall segments/buildings should merge per material). One draw call, one bounding volume, zero matrices.
  - **Needs per-entity identity (clickable, hit-flash, nameplate, dies) → InstancedMesh or separate mesh**. Merging kills raycast granularity, which our quest enemies (`src/entities/Enemy.ts`) and interactive NPCs (`src/entities/Npc.ts`) cannot afford.
  - Frustum culling is per-object (`frustumCulled` default `true`; `frustum.intersectsObject` per object — https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLRenderer.js line 1369; docs https://threejs.org/docs/#api/en/core/Object3D) [CITED]. A merged mega-mesh covering the whole valley is *never* culled; a merged mesh per region (~4–8 sectors) keeps most culling benefit at ~4-8 calls [HEURISTIC].
- Keep counts realistic: for SwiftShader at 720p, a few hundred draw calls is where CPU-side per-call overhead becomes visible at 10 FPS [HEURISTIC]; use `renderer.info.render.calls` (docs: "An object with a series of statistical information ... about the rendering process" — https://threejs.org/docs/#api/en/renderers/WebGLRenderer) [CITED] to budget, e.g. **<80 calls/frame on visible scene**.

---

## 2. Fragment-bound budget (the dominant cost) — shaders, textures, overdraw, resolution

**Rule #1 of any WebGL perf guide, doubly true on CPU:**
- MDN best practices, *Prefer doing work in the vertex shader* — *"fragment shaders generally run many more times than vertex shaders ... One common trade-off is to do some lighting calculations per-vertex instead of per-fragment (pixel). In some cases, especially with simple models or dense vertices, this looks good enough."* [CITED]

**Material complexity budget (Lambert vs Phong vs Standard):**
- No published SwiftShader multiplier table exists (searched three.js docs/manual, MDN, ANGLE docs). **Absolute multipliers: [HEURISTIC].** Structural facts that are [CITED]:
  - `#define NUM_POINT_LIGHTS / NUM_SPOT_LIGHTS / NUM_HEMI_LIGHTS / NUM_RECT_AREA_LIGHTS` are **per-program compile-time defines** — https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLProgram.js — so each distinct light-count is a separate shader program (compile = ANGLE translator + SwiftShader JIT on our CPU, a frame-stall event [HEURISTIC]).
  - Lit materials run a **per-light `for` loop in the fragment shader**: `for (int i = 0; i < NUM_POINT_LIGHTS; i++) { pointLight = pointLights[i]; getPointLightInfo(...); RE_Direct(...) }` — https://github.com/mrdoob/three.js/blob/r169/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js [CITED].
  - Structural size of `ShaderLib` files (whole file, vertex+fragment `#include` chunks): `meshbasic.glsl.js` 61 includes < `meshlambert.glsl.js` 83 < `meshphysical.glsl.js` 89, plus physical pulls in IBL/GGX/`pow()` machinery — https://github.com/mrdoob/three.js/tree/r169/src/renderers/shaders/ShaderLib [CITED].
- Working budget for us [HEURISTIC]: treat `MeshLambertMaterial` as **1×**, `MeshPhongMaterial` as **≈1.5–2×** fragment cost (adds specular `pow`+ half-vector), `MeshStandardMaterial` as **≈3–5×** (GGX + roughness + IBL texture fetches) *and* it drags many more uniforms. **Our stack is already Lambert+Basic only — hold that line.** The WoW Classic look (flat warm colors, celled by vertex paint) does not need specular at all.
- Fog is ~free: `fog_fragment.glsl.js` is one `exp()`/`smoothstep()` + one `mix()` — https://github.com/mrdoob/three.js/blob/r169/src/renderers/shaders/ShaderChunk/fog_fragment.glsl.js [CITED]. Keep `FogExp2`; keep `fog:false` on the skydome (already done, `World.ts:36` — avoids pointless per-pixel `mix` over the largest screen area; [HEURISTIC] but it's a 2-op saving on the biggest triangle in the scene).

**Texture cost.**
- MDN, *Use mipmaps for any texture you'll see in 3d*: *"Mipmaps are cheap on memory (about 33% overhead for square textures) ... It's quicker to sample from smaller texture images due to better inherent texture fetch cache locality: Zooming out on a non-mipmapped texture ruins texture fetch cache locality."* [CITED] → mipmaps are **mandatory**, they are a *win* for the CPU sampler.
- `anisotropy > 1` multiplies texel fetches per pixel; on a CPU sampler that's direct ALU/bandwidth. No published number — **[HEURISTIC]** → **keep `material.anisotropy = 1` (three.js default)**.
- [HEURISTIC] VRAM budgets are moot (SwiftShader textures live in normal RAM), but **footprint still matters**: cache misses are the same physics. RGBA8 256² full mip chain = `262,144 B × 4/3 ≈ 342 KiB` [MATH]; 10 such textures ≈ 3.3 MiB ≈ fits comfortably in L2/L3 of one core's working set. So: **texture count is limited by atlas/draw-call grouping, not by "VRAM"** — see MDN *Budget VRAM conservatively* for the GPU-world version: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices#budget_vram_conservatively [CITED, for completeness].
- Format trap: *"RGB8 in particular is often surprisingly slow ... Prefer to use RGBA8 and ignore the alpha yourself."* — MDN *Some formats (e.g., RGB) may be emulated* [CITED]. Canvas textures are RGBA anyway; just don't fight it.

**Overdraw is the #1 pixel-count multiplier — kill it with ordering.**
- Depth rejection is how we *avoid* shading pixels at all: *"When the next triangle is drawn, for each pixel if the depth is deeper than the previously recorded depth no pixel is drawn ... The solution [for transparency] is to sort transparent things and draw the stuff in back before drawing the stuff in front."* — three.js manual, *Transparency* — https://threejs.org/manual/en/transparency/ [CITED].
- Rules for our scene [HEURISTIC, each directly derived from the depth-rejection mechanic cited above + three.js's front-to-back opaque sort, §1]:
  1. **Skydome first, with `depthWrite: false` (keep `depthTest: true`)** and `renderOrder = -999`: sky pixels then get overwritten-and-tested efficiently by terrain instead of shading sky under every visible surface. (Sky is Basic = cheapest shader anyway; the win is the *count* of shaded pixels.)
  2. **Opaque-first is automatic** (three.js renders opaque list → transmissive → transparent list, `WebGLRenderLists.js` [CITED]); keep it that way: **anything that can use `alphaTest` instead of `transparent:true` should** (grass/foliage cards, banners, nameplate decal planes). `alphaTest` keeps the mesh in the depth-writing opaque bucket; `transparent:true` moves it to the back-to-back list **with depth-write off by default**, so every alpha pixel of it blends = reads framebuffer + writes framebuffer (×2 bandwidth) [HEURISTIC on the ×2, mechanics CITED in transparency article].
  3. Keep full-screen transparent layers rare (see §7 — HUD is DOM, keep it that way).
- [HEURISTIC] Quick budget: every extra full-screen blended layer at 720p costs ≈ 3.52 MiB read + 3.52 MiB write of CPU RAM per frame. Two accidental transparent full-screen passes can eat the difference between 10 and 20 FPS.

**Resolution scaling — the single biggest dial.**
- MDN, *Consider rendering to a smaller back buffer*: *"A common (and easy) way to trade off quality for speed is rendering into a smaller back buffer, and upscaling the result. Consider reducing canvas.width and height and keeping canvas.style.width and height at a constant size."* [CITED]
- three.js API: `setPixelRatio(value)` ("Sets device pixel ratio") and `setSize(w, h, updateStyle)` ("Resizes the output canvas to (width, height) **with device pixel ratio taken into account** ... Setting updateStyle to false prevents any style changes") — https://threejs.org/docs/#api/en/renderers/WebGLRenderer [CITED].
- Numbers [MATH]: pixelRatio **0.85** → 1088×612 = 665,856 px = **−27.8%** fragment work; **0.75** → 960×540 = 518,400 px = **−43.8%**. Because we are fragment-bound, that maps near-linearly to raster time.
- Upscale quality in Chromium: CSS default (`image-rendering: auto/smooth`) is **bilinear-smooth** scaling (photo-quality-ish); `pixelated` = nearest-neighbor (crisp, retro). MDN: *"`smooth` ... algorithms that 'smooth' colors are acceptable, such as bilinear interpolation"; "`pixelated` ... 'nearest neighbor' ... intended to preserve a 'pixelated' look"* — https://developer.mozilla.org/en-US/docs/Web/CSS/image-rendering [CITED]. Recommendation: keep default smooth upscale for playtest FPS (soft but pleasant at 0.85; nearest only if we deliberately want a WoW-alpha pixel look, and it costs nothing extra in Chromium).

---

## 3. Lights in the forward renderer — permutations & the per-light loop

- **Permutation cost**: light counts are `#define`d into each program (`NUM_POINT_LIGHTS` etc. — `WebGLProgram.js` [CITED §2]), so changing the number of *visible* lit lights at runtime causes a **shader recompile + SwiftShader JIT**, not a cheap uniform change [HEURISTIC on the stall duration; [CITED] for the define mechanism]. Rule: keep the light set **constant from frame 1** so the program cache never churns.
- **Per-pixel cost**: each point light = one iteration of the fragment loop with `getPointLightInfo` (normalize, attenuation) + `RE_Direct` (Lambert BRDF) — `lights_fragment_begin.glsl.js` [CITED]. Additionally `WebGLLights.js` copies every light's color/position/attenuation uniforms **every frame** (`uniforms.position.setFromMatrixPosition(light.matrixWorld); uniforms.color.copy(...)` — https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLLights.js) [CITED].
- **Is 4 point lights affordable?** [HEURISTIC — no published SwiftShader figure exists anywhere fetched]: 1 directional + 1 hemisphere is the known-good floor and already gives the WoW valley look. Each added point light adds its loop body to **every lit fragment of every Lambert/Phong/Standard mesh on screen**, i.e. multiply the per-light ALU by up to ~921,600 × overdraw-factor. 4 unculled point lights on top ≈ doubling+ of the lit fragment shader cost — that will likely break 10 FPS when the scene is full of props. **Budget: 0 point lights.** If a torch *must* be a light for gameplay reads: max 1 attached to camera-nearest torch, accept the one-time recompile (light count change!) — better: don't.
- **Fake-emissive recipes (no lights at all)** [HEURISTIC recipes, all primitives CITED from three.js docs]:
  1. **Emissive quad/sprite**: `MeshBasicMaterial({ map: radialGlow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true })` on a small camera-facing plane. Basic = unlit shader (61 includes vs 89, §2). Cost is pure alpha-blend area — **keep the glow small on screen** (a 16-px-radius glow shades ~800 px vs a full-screen light shading 900k).
  2. **Baked emissive in vertex colors** on merged geometry (add lantern halo into `color` attribute at merge time) — zero runtime cost.
  3. **Pulsing via material color**, cheap: Basic material `.color` lerp on ~3 lantern meshes.

---

## 4. Shadows — disabled is correct, and here's the baked replacement

- three.js: `renderer.shadowMap.enabled` default is **`false`**; keep it (docs — https://threejs.org/docs/#api/en/renderers/WebGLRenderer `shadowMap`) [CITED].
- The manual's own perf framing: shadow map textures *"default to 512x512. The larger you make them the more memory they take and the slower they are to compute"* — https://threejs.org/manual/en/shadows/ [CITED]. [HEURISTIC] For SwiftShader it's worse than "slower": **every shadow-casting light is an extra full scene render pass** (depth-only shaders) — that multiplies draw calls by (1 + #shadow-lights) and re-adds full vertex+raster cost before the main pass even starts. At our budget that's 2-3× frame time. **Never enable.**
- Baked alternatives [HEURISTIC recipes]:
  - **Vertex AO**: at merge time, multiply merged vertex colors by AO baked from height/occlusion (darken verts near building bases, under eaves, in doorways). Costs zero bytes and zero shader ops beyond the `vertexColors` we're already paying for (three.js `vertexColors` — https://threejs.org/docs/#api/en/materials/Material).
  - **Blob shadows**: one small `MeshBasicMaterial({ transparent:true, depthWrite:false, blending: MultiplicativeBlending })` disc under player/creatures at y≈0.02. ~200 px each, 20 NPCs → 4k px ≈ nothing; vastly cheaper than a shadow pass. (Classic WoW itself ships this exact trick.)
  - **Darkened ground vertex ring** where props meet terrain — free in the merged geometry.

---

## 5. Buffer / uniform / alloc hygiene

- **Usage flags**: three.js `BufferAttribute.usage` maps to `bufferData` usage and defaults to `StaticDrawUsage`; *"After the initial use of a buffer, its usage cannot be changed"* — https://threejs.org/docs/#api/en/core/BufferAttribute [CITED]. Keep statics default-Static; for per-frame-updated attributes (skinning-less enemy animation via attributes, minimap canvas overlay uploads) call `setUsage(THREE.DynamicDrawUsage)` **in the constructor pass, before first render** [CITED].
- **`needsUpdate` discipline**: `needsUpdate=true` bumps `version` and forces a re-upload every time it's set (`BufferAttribute` docs [CITED]). For `InstancedMesh`: set `instanceMatrix.needsUpdate` **only in frames where `setMatrixAt` actually changed something** (docs, §1) [CITED]. Static instanced meshes upload once, ever.
- **Matrix world update kill-switch**: `WebGLRenderer.render()` calls `scene.updateMatrixWorld()` **only if** `scene.matrixWorldAutoUpdate === true` (https://github.com/mrdoob/three.js/blob/r169/src/renderers/WebGLRenderer.js line 1146 [CITED]); `Object3D.matrixWorldAutoUpdate` ("If set, then the renderer checks every frame if the object and its children need matrix updates" — https://threejs.org/docs/#api/en/core/Object3D [CITED]). After world build: `scene.updateMatrixWorld(true)` once, then `scene.matrixWorldAutoUpdate = false`; keep it `true` on a small `dynamicGroup` the player/NPCs live in (renderer honors it per-subtree, docs [CITED]). Also `matrixAutoUpdate=false` on each static (docs [CITED]). [HEURISTIC] This removes a full-scene-graph traversal from every frame — with thousands of static meshes that's exactly the CPU time SwiftShader needs.
- **Per-frame uniform churn**: avoid mutating uniforms on **shared** materials inside the loop (mutating a shared material's uniforms changes *all* users and defeats the point of sharing; per-object variation belongs in instance attributes / vertex colors). Grounding: three.js uploads material uniforms once per material-per-frame in `setProgram` (renderer source [CITED: `WebGLRenderer.js`]); MDN general guidance: batching/less state churn = faster (§1) [CITED]. Exact cost figure: [HEURISTIC].
- **No allocations in the loop** [HEURISTIC, standard GC reasoning]: pre-allocate `Vector3`/`Raycaster` scratch objects in `Game.ts`/`Combat.ts`.
- **Frustum culling on merged meshes**: keep `frustumCulled = true` (default [CITED §1]) but ensure a valid bounding sphere exists (three computes it lazily; for `InstancedMesh` recompute after transforms, docs [CITED §1]).

---

## 6. Textures (we have none yet — the rules when art lands)

- **CanvasTexture upload cost**: uploading from DOM elements (canvas included) *"will incur a processing pass that will temporarily switch GL Programs internally, causing a pipeline flush"* — MDN, *texImage/texSubImage uploads (esp. videos) can cause pipeline flushes* [CITED]. Under SwiftShader that "flush" is a synchronous CPU sync-point [HEURISTIC]. Therefore: upload **once at boot** for icons/atlases; for live canvases (minimap, `src/ui/Minimap.ts`) set `texture.needsUpdate = true` **only when the canvas actually changed** (three.js manual: *"the only extra thing we need to do is set the needsUpdate property of the CanvasTexture"* — https://threejs.org/manual/en/canvas-textures/ [CITED]) — and re-draw minimap at ≤5 Hz, not per frame [HEURISTIC].
- **Shared atlas**: one texture per material family so batches don't split — MDN *texture atlasing* [CITED §1].
- **Mipmaps on** (never for 2D UI: `minFilter: LinearFilter` + no mips; MDN: *"for 2d resources that are never 'zoomed out', don't pay the extra memory surcharge"* [CITED §2]).
- 256² RGBA8 + full chain ≈ **342 KiB each** [MATH]; 12 textures ≈ 4 MiB total footprint — irrelevant vs SwiftShader's per-frame buffer traffic, so **count/atlasing matters far more than size** [HEURISTIC, built on [CITED] §0 + §2].
- WebGL 2 is three.js r169's assumed context (`three.js` docs state `WebGL1Renderer` was removed; we build on WebGL2 as verified in the project env) — VAOs are automatic and **unchanged VAOs are fastest**: *"Drawing from static, unchanging VAOs is faster than mutating the same VAO for every draw call"* — MDN [CITED]. Merged static geometry = never-mutated VAOs. Perfect fit.

---

## 7. Post-processing: none — and why the HUD-as-DOM choice is right

- No EffectComposer, ever (extra full-screen passes = ×2 full 720p fragment+blit passes [HEURISTIC on magnitude, mechanics same as §2 overdraw math]).
- **DOM/CSS HUD is composited, not rasterized by our GL context**: our `src/ui/*.ts` HUD, `Nameplates.ts`, floating combat text are DOM overlays. Chromium composites them over the canvas on the compositor thread; they add zero WebGL draw calls [HEURISTIC — but grounded in §8/§9 facts: CDP screencast captures the *already composited page surface* (protocol.d.ts [CITED §8]), so overlays ride along for free].
- `alpha:false` on the context is **not** the free option: *"Specifying `alpha:false` ... On some platforms, this capability unfortunately comes at a significant performance cost. The RGB back buffer may have to be emulated on top of an RGBA surface."* — MDN [CITED]. three.js default (`alpha:true`, premultiplied) is fine for SwiftShader; leave as-is.
- CDP screencast path re-encodes frames to JPEG in the **browser** process (`ScreencastFrameEvent.data` is "Base64-encoded compressed image" — protocol.d.ts [CITED §8]) — that encoder competes for the same CPU cores as SwiftShader [HEURISTIC]; mitigate with `quality`/`everyNthFrame` (§8).

---

## 8. Headless-Chromium specifics

**Flags we control (all descriptions quoted from https://peter.sh/experiments/chromium-command-line-switches/ [CITED], entries verified by fetch 2026-12-05):**

| Flag | Verbatim description (abridged) | Verdict for us |
|---|---|---|
| `--enable-gpu` (absence = status quo) | *"Headless uses swiftshader by default for consistency across headless environments."* | Confirms our entire premise; do **not** add `--enable-gpu` (no GPU in sandbox anyway). |
| `--disable-frame-rate-limit` | *"Disables begin frame limiting in both cc scheduler and display scheduler. Also implies --disable-gpu-vsync."* | Removes the ~60Hz begin-frame cap in headless. Useful only to measure headroom; **optional** for playtests (≥10 FPS is the target, not uncapped). |
| `--disable-background-timer-throttling` | *"Disable task throttling of timer tasks from background pages."* | Affects `setTimeout/setInterval` only; **keep it** (our `AudioEngine`/quests use timers) but it does *not* affect rAF [HEURISTIC]. |
| `--disable-backgrounding-occluded-windows` | *"Test related. Disable backgrounding renders for occluded windows."* | **Keep.** Prevents occlusion heuristics from freezing our frame production [HEURISTIC on exact effect, flag intent is quoted]. |
| `--disable-renderer-backgrounding` | *"Prevent renderer process backgrounding when set. Renderer processes keep a foreground priority at the OS level, and renderers are never told that they are backgrounded or hidden."* | **Keep** — OS scheduler priority is real money on a CPU rasterizer. |
| `--run-all-compositor-stages-before-draw` | *"Effectively disables pipelining of compositor frame production stages by waiting for each stage to finish before completing a frame."* | **Capture-determinism flag, not a speed flag** (it makes frames *slower*, more deterministic). Use for screenshots; do not expect FPS gains. |

- **rAF behavior**: *"requestAnimationFrame() calls are paused in most browsers when running in background tabs or hidden `<iframe>`s"* — https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame [CITED]. Headless page is "visible" and foreground-priority (flags above), so our `Game.ts` rAF loop runs at real pacing; the residual cap is headless begin-frame scheduling (the `--disable-frame-rate-limit` row).
- **`preserveDrawingBuffer` — YES, it costs (answer to the mission question, with citation)**: the WebGL 1.0 spec, §5.2 Drawing Buffer / context attributes says: *"If false, once the drawing buffer is presented ... the contents of the drawing buffer are cleared to their default values. ... If the value is true the buffers will not be cleared and will preserve their values until cleared or overwritten by the author. **On some hardware setting the preserveDrawingBuffer flag to true can have significant performance implications.**"* — https://registry.khronos.org/webgl/specs/latest/1.0/#5.2 [CITED]. three.js passes it straight through (`preserveDrawingBuffer = false` default — `WebGLRenderer.js` line 72 [CITED]) and its docs page carries no "this is free" claim (https://threejs.org/docs/#api/en/renderers/WebGLRenderer) [CITED].
  - Whether Chromium/SwiftShader does a literal memcpy per composite: implementation detail, no public spec guarantee — **[HEURISTIC]**: preserving an presented 3.52 MiB color buffer [MATH] is a copy-or-defer that a CPU rasterizer pays in CPU time.
  - **But do we need it at all?** CDP `Page.captureScreenshot` / `Page.startScreencast` capture the **compositor page surface** (`ScreencastFrameEvent` = frames of the page, `ScreencastVisibilityChanged`, etc. — https://github.com/ChromeDevTools/devtools-protocol/blob/master/types/protocol.d.ts [CITED]), and `tools/boot_check.cjs` uses Playwright `page.screenshot()` (CDP-based). The in-page escape hatch (`canvas.toDataURL`) is the only consumer that *needs* `preserveDrawingBuffer:true` — three.js manual, *Tips*: *"for performance and compatibility reasons, by default the browser will clear a WebGL canvas's drawing buffer after you've drawn to it"* + the `preserveDrawingBuffer:true` fix — https://threejs.org/manual/en/tips/ [CITED]. **Action:** A/B flip `Game.ts:38` to `false` under `?perf=1` and re-run `tools/boot_check.cjs`; if CDP captures stay non-blank (they should), ship `false`.
- **CDP screencast pacing knobs** (protocol.d.ts [CITED]): `Page.startScreencast({ format:'jpeg', quality, maxWidth, maxHeight, everyNthFrame, maxFramesInFlight (default 3), sendLastFrame })`. `everyNthFrame: 2` halves capture/encode load for a video target of 30fps-from-60 [HEURISTIC on the halving]. `ScreencastFrameEvent.sessionId` + `screencastFrameAck` flow-control means a slow recorder throttles delivery, not our render loop.

---

## 9. Ready-to-apply SwiftShader checklist for merge-time review (12 actions, keyed to files)

1. **`src/core/Game.ts:38`** — A/B `preserveDrawingBuffer: false` (spec says true "can have significant performance implications" §8); keep `true` only if `tools/boot_check.cjs` captures go blank. One-line flip.
2. **`src/core/Game.ts:41`** — under `?perf=1`: `this.renderer.setPixelRatio(0.85)` (−27.8% fragments [MATH]); optionally `setSize(w*0.85|0, h*0.85|0, false)` + CSS `width:100%;height:100%` upscale (default bilinear; `image-rendering:pixelated` optional) — §2.
3. **`src/core/Game.ts:36`** — never launch playtests with `?aa=1`: MSAA multiplies the per-pixel CPU raster path (heuristic; mechanics §0/§2). Default already off — enforce in the reviewer's URL template.
4. **`src/world/World.ts:35-36`** — skydome: add `mat.depthWrite = false; sky.renderOrder = -999;` (keep `fog:false` already set) — shades less, rejects faster (§2 overdraw rules).
5. **`src/world/World.ts` + every prop/NPC builder** — statics only: after build, `scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false;` and `obj.matrixAutoUpdate=false` per static; keep a dedicated `dynamicGroup` that stays auto (renderer honors it — §5).
6. **New `src/world/Props.ts` (trees/rocks/fences/walls/buildings)** — group by **region × material**, merge with `BufferGeometryUtils.mergeGeometries`, bake tint+AO into vertex colors (`vertexColors:true` on the shared Lambert) — one draw call per region-material (§1, §4).
7. **`src/entities/Enemy.ts` / `src/entities/Npc.ts`** — no per-entity lights, no new `Material` instances per mob: share one Lambert per species; if an InstancedMesh variant is used, touch `instanceMatrix.needsUpdate` only on real movement frames and `computeBoundingSphere()` after batch transforms (§1, §5).
8. **`src/world/World.ts:30-33` + `src/data/palette.ts`** — freeze lighting at exactly **1 Directional + 1 Hemisphere, added before first render, never added/removed after** (permutation stability §3). Ban `PointLight` in review; lantern/fire glow = additive `MeshBasic` quads (`depthWrite:false, fog:false`) sized <40 px radius on screen (§3 recipe 1, in `src/world/World.ts` or a new `Glows.ts`).
9. **Shadows, project-wide** — assert `renderer.shadowMap.enabled === false` in a `?perf=1` self-check; replace with vertex-AO (action 6) + a shared blob-shadow disc mesh under player/enemies (`src/entities/PlayerAvatar.ts`) (§4).
10. **`src/ui/Nameplates.ts`, foliage/grass/banners** — anything that *can* be `alphaTest: 0.5, transparent: false` must be; only genuinely alpha-blended FX (spell glints, level-up pillar) in `transparent:true`, and no full-screen transparent div *over* the canvas with CSS opacity animations that force re-composite every frame — keep HUD overlays transform-only (§2, §7, heuristic).
11. **When art lands (`src/world/` + new atlas in `docs/references/assets`)** — single shared RGBA8 atlas + mipmaps (`generateMipmap` after upload), `anisotropy=1`, no RGB8; `CanvasTexture`s (minimap) re-upload ≤5 Hz via dirty flag only (§2, §6).
12. **Telemetry + launch flags** — expose `renderer.info.render.calls/triangles/programs` on `?perf=1` (budget: calls <80, programs constant after boot — §1/§3); in `opencode.json` chrome-devtools MCP args keep/add `--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`, add `--run-all-compositor-stages-before-draw` for screenshot jobs only, and record with `everyNthFrame: 2` if FPS dips near 10 (§8).

---

## Top-6 expected wins (ranked)

1. **Resolution scale 0.85× under `?perf=1`** — direct ~28% cut of the dominant fragment-bound cost; largest single lever [MATH + CITED MDN smaller-back-buffer].
2. **Overdraw hygiene: sky `depthWrite:false`/first + alphaTest-not-transparent + zero accidental full-screen alpha passes** — converts "shaded pixels" to "rejected pixels" (CITED depth-rejection mechanics).
3. **Region×material merged geometry with baked vertex colors/AO** — collapses hundreds of potential draw calls to ~20-40 and kills per-instance matrix work (CITED batching guidance ×3 sources).
4. **Zero point lights / zero shadow maps, glow faked with tiny unlit quads + vertex AO** — removes per-light fragment loops, recompiles, and whole extra render passes (CITED light-loop + permutation + shadow-map-slow sources).
5. **`matrixWorldAutoUpdate=false` post-build + material sharing** — deletes a per-frame scene-graph traversal and uniform/program churn; renderer source explicitly honors the switch (CITED).
6. **`preserveDrawingBuffer:false` (A/B) + screencast `everyNthFrame:2`/`quality` tuning** — stops paying "significant performance implications" for a buffer CDP capture never reads (CITED spec + protocol sources).

---

## Source catalog (all fetched & verified 2026-12-05)

| # | Source | URL | Used for |
|---|---|---|---|
| 1 | MDN — WebGL Best Practices | https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices | batching, atlasing, vertex-vs-fragment, smaller back buffer, mipmaps, RGB emu, alpha:false, texImage flush, VAOs, DPR |
| 2 | Khronos WebGL 1.0 Spec §5.2 | https://registry.khronos.org/webgl/specs/latest/1.0/#5.2 | preserveDrawingBuffer semantics + perf warning |
| 3 | three.js r169 docs — WebGLRenderer | https://threejs.org/docs/#api/en/renderers/WebGLRenderer | antialias/preserveDrawingBuffer/sortObjects/shadowMap/setPixelRatio/setSize/info |
| 4 | three.js r169 docs — Object3D | https://threejs.org/docs/#api/en/core/Object3D | matrixAutoUpdate, matrixWorldAutoUpdate, frustumCulled default |
| 5 | three.js r169 docs — InstancedMesh | https://threejs.org/docs/#api/en/objects/InstancedMesh | instanceMatrix.needsUpdate, bounding sphere & frustum culling |
| 6 | three.js r169 docs — BufferAttribute | https://threejs.org/docs/#api/en/core/BufferAttribute | usage default StaticDrawUsage, needsUpdate/version, usage-immutable note |
| 7 | three.js r169 source — WebGLRenderer.js | https://github.com/mrdoob/three.js/blob/r169/src/renderers/WebGLRenderer.js | sortObjects=true:137, preserveDrawingBuffer=false:72, scene.matrixWorldAutoUpdate:1146, frustum.intersectsObject:1369 |
| 8 | three.js r169 source — WebGLRenderLists.js | https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLRenderLists.js | opaque front-to-back + material.id sort; transparent back-to-front |
| 9 | three.js r169 source — WebGLProgram.js | https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLProgram.js | NUM_*_LIGHTS program defines (permutations) |
| 10 | three.js r169 source — WebGLLights.js | https://github.com/mrdoob/three.js/blob/r169/src/renderers/webgl/WebGLLights.js | per-frame per-light uniform copies |
| 11 | three.js r169 source — lights_fragment_begin.glsl.js | https://github.com/mrdoob/three.js/blob/r169/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js | per-light fragment loop |
| 12 | three.js r169 source — fog_fragment.glsl.js | https://github.com/mrdoob/three.js/blob/r169/src/renderers/shaders/ShaderChunk/fog_fragment.glsl.js | fog = 1 exp/smoothstep + mix |
| 13 | three.js r169 source — ShaderLib | https://github.com/mrdoob/three.js/tree/r169/src/renderers/shaders/ShaderLib | basic 61 / lambert 83 / physical 89 include structure |
| 14 | three.js r169 source — BufferGeometryUtils.js | https://github.com/mrdoob/three.js/blob/r169/examples/jsm/utils/BufferGeometryUtils.js | mergeGeometries constraints |
| 15 | three.js manual — Optimize Lots of Objects | https://threejs.org/manual/en/optimize-lots-of-objects/ | mesh→draw-call overhead quote |
| 16 | three.js manual — Transparency | https://threejs.org/manual/en/transparency/ | depth rejection + transparent sorting |
| 17 | three.js manual — Shadows | https://threejs.org/manual/en/shadows/ | 512² default map, "slower to compute" |
| 18 | three.js manual — Canvas Textures | https://threejs.org/manual/en/canvas-textures/ | needsUpdate upload discipline |
| 19 | three.js manual — Tips | https://threejs.org/manual/en/tips/ | drawing-buffer-cleared default + preserveDrawingBuffer |
| 20 | three.js manual — Rendering on Demand | https://threejs.org/manual/en/rendering-on-demand/ | continuous-rAF waste framing |
| 21 | MDN — requestAnimationFrame | https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame | rAF paused in background/hidden |
| 22 | MDN — image-rendering | https://developer.mozilla.org/en-US/docs/Web/CSS/image-rendering | auto/smooth=bilinear, pixelated=nearest |
| 23 | Chromium command-line switches | https://peter.sh/experiments/chromium-command-line-switches/ | --enable-gpu "headless uses swiftshader by default", --disable-frame-rate-limit, --run-all-compositor-stages-before-draw, --disable-background-timer-throttling, --disable-backgrounding-occluded-windows, --disable-renderer-backgrounding |
| 24 | SwiftShader README | https://swiftshader.googlesource.com/SwiftShader/+/refs/heads/master/README.md | CPU rasterizer identity, SwANGLE |
| 25 | ANGLE README | https://github.com/google/angle#readme | GLES→Vulkan translation layer |
| 26 | CDP protocol types | https://github.com/ChromeDevTools/devtools-protocol/blob/master/types/protocol.d.ts | startScreencast params, frame events/ack, visibility |
| 27 | MDN — WebGLRenderingContext.getContextAttributes | https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getContextAttributes | attribute cross-reference |

Notes on dead ends (recorded so no one refetches): three.js GitHub **wiki** perf pages (404'd), `threejs.org/manual/en/rendermanyobjects|hidpicanvas` (removed slugs; superseded by #15 + MDN DPR section), ANGLE `doc/StandaloneBenchmark.md` (Android-only), webgl2fundamentals QnA (JS-rendered, no citable static text).
