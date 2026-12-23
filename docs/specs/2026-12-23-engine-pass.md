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

## Build

1. **Nozzle.** Use the new Typhoon's: 15 petals, flame holder, `typhoon_glow` as an sRGB emissive map, and its `shut` positions for opening and closing in place of scaling. Heat it over time: the holder first, then the liner; it cools slowly when reheat goes off.
2. **Nothing through the walls.** Every light the engine makes is blocked by the nozzle. Treat each exit as a disc facing aft: a surface gets light only if it stands behind the exit plane and faces it. That lights the wet ground, spray, near cloud, the stores' tail ends and the inner edges of the petals, never the fin's sides, the spine or the wing's top.
3. **Flame.** Starts at the holder, is hidden by the lip by depth, and has no edge where it leaves. Bands move apart and fade with height and speed. Its brightness goes through the shared tone curve, so it is not clipped to flat yellow.
4. **Bloom.** Taken from the lit pixels actually visible. From the side with the pipe hidden, there is none round the nozzle.
5. **Ground.** One streak for each engine, broken by joints and puddles, moving with the jet, and gone by about 20 m up.
6. **Wyvern.** Its exhaust gets the same rules at its own small scale.

## Proof

- Eight views at full reheat, half, dry power and off: dead astern, 30 degrees off, side on, from above, from ahead, on the runway, in cloud, and from below.
- Side on and from ahead: with reheat on and off, no pixel of the fin, spine or petals' outsides gets brighter beyond noise. Shown failing on the build before.
- A sheet of the same crops beside the concept frames, and a sequence of consecutive frames as reheat lights and goes out.
- Frame time on the GTX 1660 before and after.

The present test `nozzle_light` in `tools/test_typhoon.py` already holds the new model to no gaps between its petals: keep it.
