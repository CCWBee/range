# RANGE design

## Thesis

RANGE is a cinematic flight demo that is watched as much as flown. The image is the product; the
interface is instrumentation laid over it. At the second-hundredth use the player glances at
numbers and markers while looking at the aircraft and the coast. Qualities: quiet, precise,
military, lonely. Nothing on screen competes with the frame.

## Geometry

- Inset 34 px on desktop, 18 px under 700 px wide, 18 px plus the safe-area inset in touch mode. `tools/qa_phone_screen.mjs` holds every control and reading clear of the notch, the home indicator and each other.
  Text blocks anchor to the corners; the centre carries markers, with a brief target-destruction
  confirmation above them.
- Spacing scale 4, 8, 14, 22, 32 on the desktop, 4, 7, 14, 22, 32 on touch. Control height 44 px
  minimum on touch; discs 56 and 72 px.
- One radius family: text has none; on touch, panels 15 px, caps 10 px, the throttle slot 13 px, the
  lever 5 px. Nothing on the touch layer is a circle. (Replaces `touch discs are circles, panels are
  square-cornered`, which the shipped code never matched: it had rounded squares at 18 and 22 px and
  a 20 px quadrant pill.)

## Material

- The HUD is text with a 1 px text shadow over the render, plus a faint top and bottom gradient on
  `#hud` so type reads against sky and ground.
- Panels (help, the intro button, the touch controls) are the dark tint `rgba(12,22,29)` at .38 to
  .97 depending on how much must be read through them, with a hairline `rgba(214,229,237,.35)`.
  Backdrop blur is used on the touch discs only, off under `prefers-reduced-transparency`, with an
  opaque-enough fallback where `backdrop-filter` is unsupported.

## Touch material

Reasons and measurements: `docs/specs/2026-09-10-range-touch-cockpit.md`.

The phone controls share one material: a matte near-black film (`rgba(8,12,15,.52)`) over a blur at
saturation 112 %, a soft-touch grain at five per cent, a dark cut edge
(`0 0 0 1px rgba(0,0,0,.45)`) rather than a bright hairline, a lit top rim and a shaded bottom edge
from one light above and slightly left, and a tight shadow, so the ground reads through
without going to frost. There is one panel on screen, the throttle quadrant, and three caps in a
column down the opposite edge. The panel and each cap are glass of their own: the panel a .52 film
over a 14 px blur, a cap a .52 film over an 8 px blur, and nothing sits on glass. (Section 11.3 of
the spec sets both at .48 and names .52 as the fallback if the matrix fails: it did, on the locked
legend at 4.56:1, so both moved together and the material stays one.) The throttle slot, the etched
ticks, the reheat hatch and the lever are painted on the panel and never given a blur of their own.
A cap deepens its film when the control is unavailable (58 per cent) and when it is pressed (62).
A cap presses by dropping 1 px, deepening the film, brightening the legend and
inverting its rim, because it is now below the surface under the same light. Radius family on touch:
panels 15 px, caps 10 px, the throttle slot
13 px, the lever 5 px, text none. Nothing on the touch layer is a circle. HUD text never sits on a
panel: it stands on the bare frame with a tight near-black halo (text-shadow `0 0 2px`, `0 1px 2px`,
`0 0 7px`), no band, no box. (The first build carried two gradient bands on `#hud`; Charles read
them as faded bars and they went, spec section 12.) The throttle panel's film is .72, a cap's .52:
the panel is the thing the lever sits on and reads as a fixture, the caps stay glass. Without `backdrop-filter` the panel film goes to .74 and a cap's to .66; under reduced
transparency to .88 and .80, with the blur off and the grain kept.

On the rebuilt page the material is there to be seen at ENTER and goes once the aircraft is away (`body.aloft`), over the same 1.5 s
fade as the plain buttons' grounds, at once with reduced motion. This is Charles's pick of 1 January 2027 from the three directions of
`docs/specs/2027-01-01-clear-cockpit.md`, the bare one with both words of the mode switch ("Yeah that sounds good your suggestion
tbh"); the spec is `docs/specs/2027-01-01-clear-cockpit-pick.md`.

In flight the throttle is its slot and lever, each weapon is its name and count at full size on the HUD halo, and RANGE is gone. The
mode switch shows SINGLE over SALVO at all times, the chosen word lit with its detent and the other in plain ink without one, with no
glass behind them, and the words stand where they stood at ENTER. Glass comes back at once behind a control that is pressed or has
something to say (lit, locked, a weapon to follow, reloading, the brake), and behind the switch under a thumb. A cap that is only
unavailable, as BRIMSTONE is on the ground, stays bare. The switch's words carry one more close pass of the halo
(`--halo-small`), without which they fall under 4.5:1 on a white view. Full reheat brings
nothing back: the lit band in the slot and the lever say it, and the gate legends stay away unless a thumb is on the lever or the brake
is on. MUTE stays, as the pause screen has no sound control.

A tap on a word chooses that word; F, D-pad left and a click made without a pointer take the other. The older page's switch has
no reach past its 31 px halves, so a tap anywhere on it takes the other, as before. Half of a 62 px cap is 31 px, so
each word is touched past the cap, above or below, to 44 px, and the line between the words divides the two. The glass is a layer
behind each control (`::before`, and a word's own lit film on its `::after`), so that it can go and leave the legend. How the touch
areas are made, and the glass coming back under a thumb on the switch, are the builder's working choices, open to change.

## Colour semantics

- Ink `#eceded`; on the desktop, secondary `--ink-2` `#c4cfd6` and tertiary `--ink-3` `#adbdc7`,
  as colours. Hierarchy is never an `opacity` step: opacity also fades a text's halo, and a desktop
  rule's opacity leaked onto the phone's one-ink layer before 22 September 2026.
- Lit `#bdf6d4` over an `rgba(74,214,132,.95)` fringe and an `rgba(53,196,106,.50)` bloom, with an
  `rgba(53,196,106,.10)` wash on the cap behind it: a system that is live and powered. It is applied
  to the glyphs of a legend and never to a dot, and only to the gun while it is
  firing, the seeker while it is powered, the reheat band while the lever is past the gate and, on the
  rebuilt page, a weapon cap (on the desktop the legend beside its readout) while its weapon is in the
  air (on the seeker's cap the `HOLD` under its state, and the state above it goes back to the ink when the seeker is off). One
  fill takes it, and one only: the throttle fill above the idle gate lights with the reheat hatch,
  ruled on 10 September, because the lever covers about eleven of the hatch's seventeen pixels at the
  top stop and the fill is then the only cue that the reheat is lit.
- Lock and threat `#f09676`: the seeker lock, target marks `#ec8874`, the stall warning. It means
  something is about to happen, and it is now the only meaning it carries, the reheat band having
  left the family. On the touch layer `#f09676` is never a text fill: it does not clear 4.5:1 on any
  film this design uses, so a locked legend is set in the lock core `#ffd9c6` with an `#f09676`
  fringe and bloom, the warm twin of the lit ramp.
- Advisory amber `#d8cbb0` for the instructor, weapon state and every reload countdown; the bomb
  diamond `#efc487` and the laser mark `#e8c78b` are the same family.
- A resting control is monochrome. A light on this interface is always a legend that glows.
- On the touch layer there is one ink, `#eceded`. There is no secondary or tertiary grey text:
  every grey step costs film alpha the bright-cloud backdrop cannot spare, so hierarchy is size,
  tracking and position. A control that is unavailable dims its cap, not its legend.

## Type

- One family on both tiers since 22 September 2026 (Charles: one cockpit language across
  platforms; this replaces the earlier Arial and Bahnschrift desktop): Barlow Condensed (SIL OFL
  1.1, no Reserved Font Name), embedded in both bundles as a woff2 subset at
  weights 400 and 500, with the tabular figures baked into `cmap` rather than left to a feature
  setting. Legends 8 to 14 px, upper case, letter-spacing .08 to .26 em, weight 500. Numerals
  15 to 22 px on touch, 30 px on the desktop, weight 400. The hint is the one sentence-case line
  (12 px touch, 15 px desktop): capitals are the aircraft, sentence case is the instructor, and
  aircraft notices take the capitals and the advisory amber on both tiers. The condensed face runs
  at about 60 per cent of Arial's width, so desktop text that is read rather than glanced at steps
  up one size (intro copy 17, hint 15, systems 12, the control row 12).
- Tabular numerals everywhere a number changes.

- On the rebuilt page (`rebuild/game/index.html`) the sky behind the marks is lighter and changes more, so three things differ there: no target
  mark is faded (the selected one has a heavier name and a thicker tick), mark lettering is `#f7c4b2` with its own thin dark edge, and the stall line is
  the lock core `#ffd9c6` with .72 as the dim step of its flash. The loading screen is a still of the start view and not a film.

## Motion

- No decorative motion. The stall warning flashes at .7 s steps and is still under reduced motion.
  Every other movement on screen comes from the simulation, bar the load gauge's bar, which moves
  only when the load does: no sweep, no spinner, nothing animated while a stage is running. On the
  rebuilt page two more, each saying something: the plain buttons' grounds fade over 1.5 s once the
  aircraft is 100 m above the ground, and the ring round an offering cap fills as its hold takes
  (.3 s on a cap already offering a weapon in the air, where anything shorter is a tap; .18 s on the
  press that released it). With reduced motion both change at once.

## States

- Lock: colour. Stall: colour and flash, one warning on the hint line that no notice replaces.
  Paused, lost or landed: centred status text with its buttons under it. Reloading: the store's
  count gives way to `RELOAD n S` in place on its own desktop weapons row, and on touch the cap dims
  with the amber countdown, for every store including the Wyvern's rockets; no notice repeats it.
  Press, touch only: the tint deepens and the label brightens. Loading: the gauge bar alone, and
  ENTER stays dim until the textures are uploaded, every shader is compiled and the first frame is
  drawn, so nothing freezes after it lights. The stage names go to the console.

## Copy

- British English, no em dashes, middle dots as separators. Hints are one sentence, imperative, dry.
- The hint line is empty while the sortie is paused, lost or stopped after landing, on both tiers: `#status`
  already carries the instruction, and printing it a second time on the hint line is two treatments
  for one fact. On touch it is a deliberate departure from the two paused and crashed rows of the
  spec's copy table.
- Aircraft notices are capitals on both tiers and say what the tier can do: `HOLD U TO FOLLOW` on
  a keyboard, `HOLD THE CAP TO FOLLOW` on the phone. The rebuilt page's notices leave that out, since
  the control says it: `HOLD` over an eye on the cap (the seeker's cap keeps its state word, which
  says what a tap does, with `HOLD` beside the eye under it), and `HOLD U` beside the weapon's readout with
  the key drawn as a key. A hint gives directions from the nose in words
  and kilometres (`The range is 4 km ahead and to the left`), never a bearing the screen does not
  show. Air targets are named in capitals like every other label (`MIG-15`, `TU-95 BEAR`).

## Per-screen module order

- Intro: title, three lines, ENTER with ISLAND TOUR beside it (the rebuilt page), the aircraft switch, the skin switch, small print, CREDITS (the rebuilt page); until ENTER lights, the load
  gauge alone under the title, where ENTER will stand (on touch too; the published page keeps it at the bottom left).
- Touch intro: title, one line, ENTER with ISLAND TOUR beside it (the rebuilt page), the aircraft switch, the skin switch, one placard line, CREDITS (the rebuilt page). The
  skin switch is absent while the Wyvern is chosen: its paint is its own.
- Play: markers; then brand (top left), location (top right), telemetry (bottom
  left), systems (bottom right), the hint above the telemetry.
- Touch: markers; the slider (left); the weapons column (right, vertically centred against the
  slider); brand alone (top left); PAUSE and RECENTRE (top
  right); airspeed, altitude and heading (bottom left); weapon state and the hint.

## Registry

| primitive | where | notes |
| --- | --- | --- |
| corner text block | `#telemetry`, `#flightstate`, `#systems` | label, numeral, unit |
| marker | `#markers` SVG groups | one job each; a target label is its name above the object and its distance below it, never over it, and it gives way to any label already placed (the selected target first, then the nearest), keeping its hp tick; none is drawn over the screen's print or, on touch, below the foot of the readouts; the bomb diamond, and the diamond of a target with a bomb on its way, are held on the lower edge when their place is under the picture, in the aiming circle's dashes, which mean out of the picture on every marker |
| target label | `#markers .target-mark` | both tiers; an hp tick 14 px above the object, its name above the tick and its distance below the object, 7.5 km at most; the tick's length is the hit points left, whatever took the rest (`src/damage.js`); the selected target at full strength, the others at .64; the player's own aircraft is placed before any label, as the rectangle round its silhouette (26 extreme points of the drawn airframe, measured once per aircraft and projected each frame, `aircraftRect` in `src/hud.js`), so a name that would print across the jet is hidden with its distance and the tick stays; a munition or map camera reserves nothing, since no jet is in the way |
| kill confirmation | `#killConfirmation` | top centre, white lettering over a slightly larger red outline; names air, ground or naval destruction for 2.4 seconds; queued once per target, paired with a short metallic cue through the existing mute control |
| status text | `#status` | paused, lost, landed, a graphics reset; its controls (RESUME, ISLAND TOUR, FLY AGAIN, CHANGE AIRCRAFT, RELOAD) are caps, `#status .key`, built by `stopScreen` in `src/hud.js`; the one the screen is for is larger and shows its key; on touch the stop veil is `#hud`'s own background colour, so it dims the render under the HUD's text and under everything `#touch` draws rather than over them |
| island tour | `#tour` | the whole screen is one way out (tap, click, Escape or P); all else is hidden, the place's name comes and goes at the foot in the HUD's own lettering, and END TOUR is a `.key`; it stands above the pause screen until a frame after it ends, so that a second tap presses nothing |
| plain text control | `#buttons button`, `#touch .text` | no border, no background; on the rebuilt page each stands on a ground, the `.key` material drawn behind the word, from ENTER until the aircraft is 100 m above the ground (`body.aloft`, set in `src/hud.js`), and again at the next sortie; the ground takes no room and the touch area is the button's own |
| panel | `#quadrant` | touch only; a .72 film over a 14 px blur; radius 15; on the rebuilt page it is a layer behind what it carries, gone once the aircraft is away, the slot keeping a film and edge of its own, and back at once under a thumb or with the brake on, not for full reheat |
| switch cap | `#touchWeapons .key`, `#start`, `#menuTour`, `#status .key`, `#error .key` | the caps are touch only; ENTER and the stop-screen and failure caps are the same `.key` material on both tiers; 62 x 62 on touch, radius 10, its own .52 film over an 8 px blur; a column of three, SEEKER, BOMB, GUN; legend line and numeral line; states resting, lit, locked, dim, reloading (the amber numeral), pressed, and on the rebuilt page watch: lit, `HOLD` over an eye, the number kept, a ring that fills while it is held; a lock does not take it away (the cap keeps the lock colour, since the seeker finds its target again moments after a launch), a tap on it does what a press did and a hold follows the weapon in the air; on the rebuilt page a weapon cap's face is on its `::before` and goes once the aircraft is away unless the cap is pressed, lit, locked, watch or reloading, leaving name and count on the halo (a cap dim only for being on the ground goes too) |
| weapon mode selector | `#salvoMode` | touch, with Brimstone only; left of BRIMSTONE, 48 px wide and the cap's height, SINGLE over SALVO with the chosen one lit; the throttle's .72 film at ENTER and under a thumb, none otherwise once the aircraft is away; a tap chooses the word tapped (on the older page, whose words have 31 px each, a tap takes the other); each word is touched over 44 px or more, the part past the cap drawing nothing; no word moves with the fade, a press or a change; on the desktop it is F, said beside the readout |
| gate legend | `#quadrant .gate` | touch only; 8 px, etched on the panel beside the slot; monochrome, because the string is the signal and never a lit legend |
| throttle quadrant | `#quadrant.panel` | touch only; a 26 px slot cut into a panel, with etched ticks, the MIL detent, the reheat hatch, the fill and a metal lever |
| HUD halo | `#hud` text-shadow, `#markers` drop-shadow | both tiers; the tight dark halo every HUD text block and marker stroke stands on; no band, no box |
| lit legend | `.lit`, `.locked` | a legend that glows: core colour, 1 px fringe, soft bloom, a wash on the cap behind it; never a dot |
| load gauge | `#loading` | both tiers, intro only, until ENTER lights; the switch slot's material laid flat (slot tint, inset shade, lip, cut edge), 220 x 8 px (180 on touch), radius 4, etched every tenth like the throttle quadrant, with a `--metal` bar advancing in it; above it the legend `Loading`, the stage being written to the console; on the rebuilt page 260 x 8 px (220 on touch) with the share done at the right of the legend, `Still loading` after 12 seconds without movement, and after a minute the failure box with RELOAD, which goes again if loading moves; monochrome, since loading is not a live system; `role="progressbar"`; one writer, the `load-gauge` script in `index.html`, which only moves forwards |
| toggle switch | `.switch`: `#aircraftSwitch`, `#skinSwitch` | both tiers, intro only; a 60 x 26 slot with a 26 px `--metal` knob at one end and a legend either side; monochrome, the knob's position is the state; a tap anywhere on the row outside the legends toggles it, committed on release, and a drag past 6 px follows the pointer and snaps to the end it crosses; the first legend is 68 px wide so stacked switches share one slot column; never a native select, which is what the aircraft choice first shipped as; unavailable until ENTER lights, as ENTER is: the knob darkens, the legends keep their ink, the row takes no input |
| rumble switch | `#rumbleSwitch` | the rebuilt page's pause screen, at the right of the sensitivity; the toggle's slot and knob in one button (`role="switch"`), its name to the left and ON or OFF to the right; there only while the controller last in use has motors |
| slider | `#settings` | the rebuilt page's pause screen only, both tiers; the throttle quadrant's slot and metal lever laid flat, a legend to its left; drawn on a plain range input, so keys and a screen reader work it |
