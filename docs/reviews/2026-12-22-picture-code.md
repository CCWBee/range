# Range · Graphics review

The game is considerably closer to the concepts in colour and composition than in surface response. The giveaway is what happens where materials meet. Water, concrete, rock, vegetation and cloud retain remarkably uniform properties across their boundaries. The concepts have much more variation in those transitions.

I would keep the architecture in `PLAN.md`. The offline work is a considerable advantage. I would relax the restriction on extra render targets for cloud depth.

One important qualification. The supplied captures predate the current pavement, land, lighting and aircraft changes. I reviewed the current source against those captures. All costs below are engineering estimates for the GTX 1660 at 1080p.

## 1. Reheat reflections and spray

**The reflection is partly outside the picture.** I projected both `wetWork` light positions through the actual `frame` camera, mirroring them about the concrete at Y = 0.022.

| Take-off framing | Left reflection | Right reflection |
|---|---:|---:|
| Current | (820, 1059) | (899, 1061) |
| Aircraft Y 2.25 m, camera distance 25 m | (828, 921) | (899, 922) |

There are only 19 pixels below the current right-hand reflection. The concept has roughly 80 at its smaller resolution.

There is another complication. The new pavement generator specifies grooved asphalt at the current take-off position. I sampled the two reflection centres in its 10 cm data. Both have wetness 120/255, below the standing-water threshold of 128. For a concrete comparison, stage at Z = −1450 with the second framing above.

**Why `buildPavement` produces a blotch.** Its `side` and `rise` measure angular distance from a mirrored point. The broad vertical half of the highlight extends downwards, mostly off screen. Its intensity hardly responds to surface orientation or joints. The broad inverse-square illumination underneath further joins the two lights together.

I would replace that highlight with an anisotropic distribution of reflecting surface slopes. At each pavement fragment, for each nozzle, use this approximation.

```glsl
vec3 E = normalize(cameraPosition - wp);
vec3 L = normalize(fire - wp);
vec3 H = normalize(E + L);
vec2 axis = normalize(cameraPosition.xz - fire.xz);
vec2 side = vec2(-axis.y, axis.x);
vec2 slope = H.xz / max(H.y,.08)
           - N.xz / max(N.y,.08);
vec2 v = vec2(dot(slope,side),dot(slope,axis));
vec2 width = mix(vec2(.028,.115),
                 vec2(.009,.025),pool);
vec2 q = v / width;
float highlight = 1. / pow(1.+dot(q,q),2.);
```

These widths are starting values. The wider longitudinal distribution draws the reflection towards the camera. The actual half-vector puts it in the correct place through turns, pitch changes and lateral camera movement.

- Integrate three weighted samples along each luminous exhaust, using the same transforms as `Jet.update`. Include nozzle radius in the minimum angular width. Reduce the diffuse orange contribution substantially.
- Use `paving` height gradients to perturb the normal. Add a joint coverage channel to the data bake, attenuating the reflection by roughly 80% at open joints. Preserve bright, narrow reflections where pools cover them.
- Add a weaker, wider second lobe for damp aggregate. Keep the two bright cores separate. Apply everything before `grade`.
- Filter the normal variance over the pixel footprint. At speed, widen that footprint along ground-relative velocity by the chosen shutter interval. The reflected source itself has no persistent trail.

**Spray.** `buildSpray` already integrates density correctly, but its orange source sits at a fixed local height and decays almost immediately. Pass both actual nozzle segments into spray space. For each sample, find the closest point on each segment and add orange scattering proportional to

`power × exp(−opticalDepth) / (0.35 + distance²)`.

Use two short density samples towards the source for optical depth. Carry the mist backwards at a speed related to the aircraft and exhaust, expanding and cooling it with age. Gate emission by local pavement wetness and nozzle clearance. Stop the ray at opaque geometry.

**Cost** roughly 0.3 to 0.9 ms, principally spray.

**Failures and tests** Check stationary reheat, 40 and 90 m/s, rotation, lateral chase angles of ±35°, and a camera crossing directly overhead. Guard the zero-length horizontal axis. Track the projected mirror positions against the rendered cores. Check that joints remain fixed to the ground and spray never covers the aircraft from behind.

## 2. Coast and granite

**The distant coast has a geometry problem.** I ran `Land.choose` against the current tile index and staged cameras.

| View | Distance to coastal tile centres | Mesh spacing |
|---|---:|---:|
| Bomb | 0.75 to 1.68 km | 4.88 m |
| Bomb | 3.83 to 6.03 km | 39.06 m |
| Cloud break | 7.39 to 13.64 km | 78.13 m |

A 78 m triangle grid cannot preserve the outline that `shore` describes at 2 m resolution. `buildRocks` also removes all blocks beyond 2.6 km.

**Bake a separate coastal strip.** Extract the sea-level contour from `World.heights` at 2 m spacing, finer around La Corbière. Retain islands, holes and detached reefs. Simplify it into three meshes with maximum horizontal errors of approximately 0.5, 2 and 5 m. Triangulate a band extending from submerged rock to about 40 m inland, stitching its inland edge into the terrain. Select detail by projected error.

Bake dark intertidal rock coverage, crevice occlusion and exposed rock height into the strip. Preserve coverage when reducing resolution. This keeps the broken silhouette when individual boulders disappear.

**Surf.** `buildSea` has useful ingredients already. Its repeated distance contours make the beach look outlined. Derive a shore normal from signed-distance gradients, and modulate breaker strength by exposure to incoming swell, seabed slope and shelter. Use travelling fronts with locally varying phase and a decaying foam wake.

`foam = max(breakingNow, previousFoam × exp(−dt/3))`

A small world-aligned scrolling texture can hold the wake. At distance, use baked average foam coverage instead of evaluating unresolved `foamNet` threads. Keep gaps of dark water between reefs.

**Near granite.** `rock_field` warps every face before meshing, rounds every block and adds displacement throughout. `smooth` then softens much of the remaining structure. This produces the folded appearance.

Generate fractured convex blocks by intersecting planes, with two dominant local joint directions shared across neighbouring blocks. Chamfer selected edges, split a few corners and confine most noise to colour and normal detail. Preserve planar normals across faces and sharp normals across fractures. Bake crevice occlusion between adjacent rocks as well as within individual rocks.

`buildRocks` currently selects one projection despite calculating three weights. Blend all three projections, using normals and coordinates in the same space.

**Cost** approximately 0.3 to 0.9 ms, potentially offset by removing many small distant instances.

**Failures and tests** Look for doubled shores, floating foam, tile cracks and disappearing islets. Fly the same headland at 1, 3, 6 and 10 km, then at 30 m clearance. Compare silhouettes with the full-resolution height contour. Preserve the real sandy stretches of St Ouen's Bay.

## 3. Roads and heath

The road painter in `World.raster` reduces each road to a coverage mask. `paint` then replaces the underlying colour and suppresses microrelief. It has lost the information needed to draw wheel tracks, drainage and worn shoulders.

**Keep road coordinates through the bake.** For each texel near a mapped segment, retain distance along the road, signed lateral distance `u`, half-width `w` and road class. Blend overlapping segments at junctions.

For a typical two-lane road, begin with a crowned surface and shallow wheel depressions.

```text
crown = 0.025 × (1 − (u/w)²)
rut   = Σ exp(−((u − wheelLine)/0.23)²)
height = crown − 0.012 × rut
```

Use appropriate wheel positions for each road width. Add a shallow drainage channel beyond the edge, gravel shoulders, occasional repairs and tongues of vegetation. Disturb the edge with correlated noise along the road. Let the existing `World.raster` lighting and occlusion calculation see this relief.

**Heath needs drainage.** `paint` currently gives the dunes standing water from independent noise. Calculate depressions and flow accumulation from a gently smoothed terrain surface plus the heath microrelief. Fill depressions to their spill height, cap the water depth, and reject exposed slopes.

Use the resulting moisture field to correlate darker peat, standing water, pale grass and gorse. Extend the range's worn ground irregularly around the pads and along vehicle access routes. The current straight access track is particularly conspicuous.

Export two components of the baked surface normal alongside wetness. The land fragment shader currently reflects almost everything about vertical up. Give roads and shallow pools distinct roughness and normal responses.

**Cost** mostly offline. Approximately 0.15 to 0.45 ms for an additional filtered normal lookup and improved reflections. Two extra uncompressed channels add about 100 MB for 150 resident tiles with mips. Restrict them to detailed tiles initially.

**Failures and tests** Check junctions, road widths, water running uphill, repeated puddles, tile boundaries and cars sitting above the surface. Compare low passes with the bomb pose and a 1 km climb. Wheel tracks should disappear gradually while the overall road remains legible.

## 4. Cloud shape, light and depth

The cloud-break image exposes the largest remaining atmospheric weakness. Individual banks have almost level bottoms and remarkably consistent thickness. Their edges are noisy, but their overall shapes remain obvious.

**Change `gridOf` before increasing the ray count.** Its footprint and vertical envelope determine nearly everything. Build each bank from overlapping three-dimensional lobes, including smaller lobes hanging below the main body. Vary base height by 60 to 180 m over several hundred metres. Warp all three coordinates before evaluating the envelope. Preserve sparse detached wisps beneath it.

In `WALK`, use the existing red billows and green erosion at different strengths through the density range.

```glsl
float body = smoothstep(.18,.78,macro + .42*(big-.5));
float edge = 4.*body*(1.-body);
float rho = max(0.,body - .65*edge*fine);
float A = 1.-exp(-rho*extinction*ds);
```

Add a separate low-density wisp term outside the main body. Avoid the final opacity suppression that removes the faintest threads.

**Lighting.** Retain `gridOf`'s three baked light channels for broad illumination. At occupied samples near an edge, take three further density readings towards the brighter horizon at approximately 25, 70 and 160 m. Integrate their optical depth. Use a forward scattering phase function,

`P = (1−g²) / (1+g²−2g cosθ)^1.5`, with `g ≈ 0.65`.

Normalise its strength artistically. This gives bright translucent rims, shadowed interiors and cold undersides without making every outline glow.

**Depth.** `Clouds.lay` writes the depth of the layer entrance. `Jet` subsequently draws over the entire cloud. `thickness` samples one coarse voxel at the aircraft. None can represent another aircraft halfway through a bank.

Render opaque geometry, including aircraft, into a colour target with a sampleable depth texture. Reconstruct each pixel's opaque ray distance with the inverse projection matrix. Clamp `WALK` to that distance. Composite premultiplied cloud radiance using `Ccloud + T × Copaque`. Use depth-aware upsampling and re-march discontinuities at full resolution around aircraft silhouettes. Apply the common grade once after composition.

Keep the distant panorama. It supplies the upper deck economically.

**Cost** approximately 1.5 to 3.5 ms additional, strongly dependent on cloud coverage and depth-edge frequency. Use 8 to 16 m steps near occupied boundaries, longer steps inside empty regions and early extinction. Add conservative empty-cell skipping.

**Failures and tests** Fly above, below and through each bank. Place aircraft before, inside and behind the same cloud. Check wing edges against bright sky, rapid rolls, approaching wisps and distant cloud appearing suddenly.

## Other defects worth fixing

- `PLUME` marches a normalised length of one with axial steps approaching 0.55. Some views get only two useful samples. Intersect the cone bounds and distribute the 18 samples across the actual interval.
- `WALK` can exhaust 110 occupied steps after only 4.18 km from the camera despite its 17 km limit. Track remaining distance explicitly.
- `gridOf` has 331 materially occupied cells on its negative-Z boundary in my check. Fade or extend that boundary.
- `Paving.send` regenerates mipmaps for entire texture arrays after every page upload. Batch uploads or supply precomputed mip levels.
- Several shaders use descending `smoothstep` edges, which GLSL leaves undefined. Replace them with `1.0-smoothstep(low,high,x)`.
- `pose` leaves every mounted bomb visible alongside the released one.
- Landing largely hides the wheels behind the wing. Adjust the relative camera elevation separately from its framing tilt. The concept's runway also occupies substantially more of the frame.
- The real airport geography differs from the concepts. The missing sea beside the runway cannot be solved by shading alone.

## Order of work

| Rank | Change | Gain | Effort |
|---|---|---|---|
| 1 | Take-off framing, concrete pose, plume sampling | Very high | Low |
| 2 | Twin slope-based reflections | Very high | Medium |
| 3 | Cloud envelopes, wisps and directional lighting | Very high | Medium |
| 4 | Coastal strip and distant rock coverage | Very high | High |
| 5 | Road coordinates and heath drainage | High | Medium |
| 6 | Internally lit spray | High | Medium |
| 7 | Faceted granite and improved surf | High | Medium |
| 8 | True cloud depth and composition | High in flight | High |
| 9 | Remaining shader and streaming defects | Moderate | Low |

The plan's hard flight already reaches 10.2 ms at the 95th percentile. I would aim to keep that below 15 ms after these changes, measuring each addition with `hold` and `fly(60,{path:'hard'})`. The cost estimates are uncertain, particularly cloud depth and additional texture bandwidth.

**Verification:** Read the plan, all 11 renderer modules and all 12 Python generators, inspected all eight supplied images, and ran read-only numerical checks of projection, pavement data, terrain selection and cloud coverage. The numerical checks completed successfully.

**Outstanding:** Fresh Brave captures of all four poses, moving coastal and cloud checks, and GPU timings. No recommendations above have been implemented or benchmarked.

