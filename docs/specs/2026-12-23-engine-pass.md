# Engine pass: nozzles and the light they make

## When

After `feat/finish` and the new Typhoon are both in `rebuild/picture`. Not before: the stand-in engines go, so work on them is thrown away. This is one pass over the whole engine, not a patch on each part.

## Asked for

The owner, 23 December 2026: the engine nozzles, how their light interacts with things, the afterburner flame and light leaking out of the side of the engine need a pass later, with modern War Thunder screenshots as reference.

## What is wrong now

Seen in `out/rebuild/engines-close.jpg` and `out/rebuild/nozzles.jpg`:

1. `picture`: each pipe is a flat yellow disc that fills the nozzle. No depth, no petals, no flame holder.
2. `land`: a soft halo wider than the nozzle, so light seems to come through its wall.
3. `light`: orange lies on the outside of the petals between the two engines, which is the leak, and the back of the jet and the fin are orange too. Its flame is a solid tube of one colour.
4. In all three the flame starts as a separate object, with a visible step at the lip.

## What the references show

Looked at in an image search, not saved: War Thunder wiki and forum shots of the Typhoon, and photographs of the EJ200. The concept frames and `out/refs/reheat.png` agree with them.

- From outside and to the side, the petals are the darkest thing on the aircraft. The glow is seen only by looking into the pipe.
- Inside: near white at the flame holder, orange down the liner, deep red then dark at the lip. The vanes stand dark against it.
- The flame begins inside the pipe, about as wide as the exit, pale and thin enough to see through, pink to orange, with a few soft bright bands that fade along it.

## The owner's reference pictures

In `out/refs/engine/` of the main checkout (`1.png` to `5.png`, some `.webp`). They are other people's work: look at them, never commit, publish or trace them. Read them before starting.

- **`3.webp`, a Typhoon climbing by day: the first target.** Dark metal petals with a short, hard-edged ring of orange inside the lip, then a pale pink flame that can be seen through. The outside of the petals carries no glow.
- **`1.png`, the same aircraft at dusk, from below: the target for our light.** White-yellow at the exit for about one pipe width, turning to salmon pink, with ring after ring down the flame and torn, uneven edges. The flame is six or more nozzle widths long and fades out with no end.
- **`2.png`, at night.** The rings keep going to the tail, each dimmer and redder. A thin, darker red-brown sheath runs round the bright core.
- **`4.webp`, nine other jets.** Rings sit at even steps and shrink along the flame. Seen from behind, the flame holder and the liner read clearly through it. The metal beside a lit nozzle picks up a warm light on the faces that look at the flame: the inner sides of the fins and tailplanes, and the body between two engines. By day, blue and violet flames appear too; ours stays pink to orange, as in `1` to `3`.
- **`5.png`.** The weak version is a smooth white-pink spike. The strong one has separate warm rings.

Faults in these pictures not to copy: the stippled patches on the body in `1.png` and `2.png`, and the blown-out white on the metal between the nozzles in `1.png`.

`3.webp` also shows vapour streaming off the wing and body in a hard pull. That is a separate, later idea for this damp air, not part of this pass.

## Seen in the joined scene, 24 December

The owner: the reheat "looks off", it "doesn't get those diamonds and it's kinda opaque when it should be clearer". These two are the first things the pass is judged on.

- **Clear.** The flame adds light and hides nothing. Fin, runway, horizon and the far nozzle's flame can be made out through it along its whole length, and through all but the first nozzle width at full reheat. It is brightest where the line of sight through it is longest and thins to nothing at its sides; no solid tube, no outline.
- **Diamonds.** Separate bright shapes inside the clear flame, not stripes painted across a tube. Each is a pair of cones meeting at a waist, pointed fore and aft, brightest at its centre, with a visibly dimmer gap before the next. Even steps close to one nozzle width at first, each shape smaller and dimmer than the last. At least six can be counted from the side at full reheat in the chase view at dusk, and they still read at the usual chase distance.
- Proof: a side view with something of high contrast behind the flame, showing it through; brightness plotted along the flame's centre line with the peaks counted; and the chase view at normal size, not only a close crop.
- A phone version from the start: no ray march through the flame there unless its cost is shown to be small.

## Build

1. **Nozzle.** Use the new Typhoon's: 15 petals, flame holder, `typhoon_glow` as an sRGB emissive map, and its `shut` positions for opening and closing in place of scaling. Heat it over time: the holder first, then the liner; it cools slowly when reheat goes off.
2. **Light only where it can reach.** Two sources. The pipe's mouth is a disc facing aft and lights only what stands behind it and faces it. The flame is a line of light behind the mouth, strongest in its first two metres, and lights surfaces that face it with nothing between: the trailing edge and rear foot of the fin, the housing between the engines, the flaperons' rear edges, the stores' tails, wet ground, spray and near cloud. It is a gentle warm tint that dies within two or three metres. Nothing passes through metal: the outsides of the petals, the spine, the fin's forward part and the wing's top get none. No stipple and no clipped white patches.
3. **Flame.** Starts at the holder, is hidden by the lip by depth, and has no edge where it leaves. White-yellow for about one nozzle width, then salmon pink that can be seen through, inside a thinner red-brown sheath with torn edges that move. Rings at even steps, each smaller, dimmer and redder, for six to ten nozzle widths, then nothing. The steps lengthen with speed and thrust, and at half reheat the flame is shorter with fewer rings. By day it is faint, at dusk it carries. Its brightness goes through the shared tone curve, so it is not clipped to flat yellow.
4. **Bloom.** Taken from the lit pixels actually visible. From the side with the pipe hidden, there is none round the nozzle.
5. **Ground.** One streak for each engine, broken by joints and puddles, moving with the jet, and gone by about 20 m up.
6. **Wyvern.** Its exhaust gets the same rules at its own small scale.

## Proof

- Eight views at full reheat, half, dry power and off: dead astern, 30 degrees off, side on, from above, from ahead, on the runway, in cloud, and from below.
- Side on and from ahead, with reheat on and off: no pixel of the spine, the wing's top, the fin's forward part or the petals' outsides gets brighter beyond noise, and the faces that look at the flame do. Shown failing on the build before.
- Views matched to `1.png` and `3.webp`, set beside them for judging (that sheet stays private).
- A sheet of the same crops beside the concept frames, and a sequence of consecutive frames as reheat lights and goes out.
- Frame time on the GTX 1660 before and after.

The present test `nozzle_light` in `tools/test_typhoon.py` already holds the new model to no gaps between its petals: keep it.
