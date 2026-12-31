// RANGE airframe table: everything that differs between the two aircraft, in one place. Before
// this file the Typhoon and the Wyvern were told apart by `airframe === 'wyvern'` in seven files, so
// a third aircraft, or the Wyvern's deferred fidelity work, meant finding every one of them. Code
// that behaves differently per airframe now reads a field of `flight.spec` (physics.js gives every
// Flight one) instead of comparing the name, and a new airframe is a new entry here.
//
// Plain data and pure functions only: no three.js, no DOM, so physics.js, the tests and the
// renderer modules can all import it. The Typhoon's numbers are the ones physics.js carried before
// the table existed, unchanged: tools/test_airframes.mjs flies both airframes and pins the result.
//
// Fields:
//   throttleMax   the top of the lever; the Typhoon's 1.12 is reheat, a propeller stops at 1
//   reheat        whether the engine has an afterburner (the lamp and the extra thrust)
//   propeller     a turboprop: the touch lever shows MAX not MIL, and the props turn
//   bombs, rounds the stores a sortie starts with, and the size of the reload
//   mass          kilograms: `base` empty of bombs plus `perBomb` for each one still carried
//   cd0           zero-lift drag coefficient, before the gear, airbrake and bombs add theirs
//   aero          the wing (`area` m2, `span` m, `chord` m) and the coefficients: lift `cl0`, `clAlpha`
//                 per radian up to `alphaStall`, `clMax` there, `flapLift` added with the gear down;
//                 `cdGear`, `cdBomb` each, `induced` (drag per lift squared); then side force, roll,
//                 pitch and yaw per radian of sideslip, of half-span or half-chord rate, and of
//                 control surface. Signs as in physics.js. `coordination` is the rudder, in radians per
//                 rad/s, that answers a yaw rate the bank and the roll do not call for; 0 leaves it out.
//                 `elevatorGain` is the elevator, in radians per rad/s of pitch rate still wanted at
//                 15 kPa: too high for the wing's size and the elevators slam from stop to stop near the stall.
//                 `pullArrest` is the share of the elevators' power the instructor counts on to stop a
//                 pull at its greatest angle of attack, below twice the stalling speed: too high and they
//                 slam there in the same way (the Typhoon fails its swing count at 0.3); 0 leaves the limit out
//   inertia       kg m2 at full mass, about the pitch, yaw and roll axes
//   limits        what the controls ask for at most: `pull` and `push` as g and rad/s, `roll` as
//                 rad/s reached at `speed` m/s and cut by full stores and by the gear; `breaks` is
//                 the load factor, up and down, the structure fails at
//   gear          `tailwheel`, and the three legs: the third wheel first (it steers), then the left
//                 and right mains. A leg is the bottom of its tyre in body metres (`x`, `y`, `z`),
//                 the `belly` height there with the gear up, the spring `k` N/m and its `share` of
//                 the weight. `brake` is the grip of the braked mains and
//                 `steer` the share of the steering law's angle, less for a short wheelbase.
//                 `rest` pins the parked height and pitch; without it they are solved
//   tips          body points that scrape when they touch: nose, propeller, wingtips, tail. A fourth number is how
//                 stiff one is beside the airframe's skin, for a propeller that bends
//   thrust(...)   newtons from the engine's spool and reheat state, speed, mach and density
//   gun           `period` seconds between shots, `speed` muzzle velocity in m/s, `muzzles` the
//                 lateral offsets of each barrel; `wing` mounts them in the wings and converges
//                 them 400 m ahead, otherwise one shot leaves the nose along the line of flight.
//                 `ports` are the ends of the modelled barrels, where a wing gun's shots are drawn from
//   store         the heavy store on keys 2 and 3: its cap's `name`, its mesh `asset`, whether it
//                 is a `torpedo` (unguided, called by its own name, with its own `away` notice) or a
//                 laser-guided Paveway
//   designator    carries a laser designator, so L and the PAVEWAY cap designate
//   rockets       fires RP-3 rockets in place of the heat-seeking missile
//   separateModel its mesh is a group of its own, not the Typhoon's parts (src/aircraft.js)
//   keepInPicture the chase camera tilts in a hard turn to hold the aircraft inside the picture
//   skins         the intro's grey and heritage skin switch applies
//   gearSpeed     km/h: the speed both tiers give for lowering the gear, and below which the phone's
//                 gear comes down by itself. The model sets no gear limit, so this is advice, kept above
//                 the airframe's approach speed
//   help          the desktop help sheet's wording for the weapon keys; `seeker` is null where Alt + X
//                 does what the missile key does, and the two share one row
//   text          the notices that name the aircraft

const TYPHOON_MASS = { base: 14200, perBomb: 250 };

export const SPECS = {
  typhoon: {
    throttleMax: 1.12,
    reheat: true,
    propeller: false,
    bombs: 4,
    rounds: 150,
    mass: TYPHOON_MASS,
    gearSpeed: 335,
    cd0: 0.021,
    aero: {
      area: 51.2, span: 10.95, chord: 4.7,
      cl0: 0.05, clAlpha: 3.4, clMax: 1.14, alphaStall: 0.32, flapLift: 0, clElevator: 0.35,
      cdGear: 0.025, cdBomb: 0.004, induced: 0.16,
      cyBeta: -0.85, cyRudder: 0.18,
      rollBeta: -0.06, rollP: -0.32, rollR: 0.10, rollAileron: 0.11,
      pitch0: -0.02, pitchAlpha: -0.30, pitchQ: -7.5, pitchElevator: -1.2,
      yawBeta: 0.10, yawR: -0.28, yawP: -0.02, yawRudder: -0.09, yawAileron: 0.012,
      coordination: 0, elevatorGain: 0.9, pullArrest: 0.2,
    },
    inertia: { pitch: 105000, yaw: 120000, roll: 24000 },
    limits: {
      pull: { g: 10, rate: 1.2 }, push: { g: 6, rate: 0.8 },
      roll: { rate: 4.2, speed: 120, stores: 0.5, gear: 0.6 }, breaks: [12, -5],
    },
    gear: {
      tailwheel: false, brake: 0.505, steer: 0.8,
      legs: [
        { x: 0, y: -1.83, z: -3.24, belly: -0.9, k: 217800, share: 0.27 },
        { x: -1.935, y: -1.87, z: 1.2, belly: -0.9, k: 242000, share: 0.365 },
        { x: 1.935, y: -1.87, z: 1.2, belly: -0.9, k: 242000, share: 0.365 },
      ],
      rest: { height: 1.645, pitch: 0 }, // the mains compressed 0.225 m
    },
    tips: [[0, -0.3, -8], [-5.4, -0.1, 3.9], [5.4, -0.1, 3.9], [0, -0.3, 6.4]],
    thrust(spool, reheat, speed, mach, thrustScale) {
      return 120000 * (0.04 + 0.96 * Math.min(spool, 1)) * thrustScale * (1 + 0.25 * mach)
        + 60000 * reheat * thrustScale * (1 + 0.4 * mach);
    },
    gun: { period: 0.065, speed: 1020, muzzles: [0], wing: false },
    store: { name: 'PAVEWAY', asset: 'bomb', torpedo: false, away: null },
    designator: true,
    rockets: false,
    separateModel: false,
    keepInPicture: false,
    skins: true,
    help: {
      gun: '27 mm cannon',
      bomb: 'Release Paveway',
      seeker: 'Switch the missile seeker on or off',
      missile: 'Fire a locked missile',
    },
    text: { noDesignator: null },
  },
  wyvern: {
    throttleMax: 1,
    reheat: false,
    propeller: true,
    bombs: 1,
    rounds: 400,
    mass: { base: 9500, perBomb: 850 },
    // Published for the S.4 (Wikipedia, "Westland Wyvern", after D. N. James, Westland Aircraft since
    // 1915): 355 sq ft of wing, 44 ft span, 3,560 shp with 1,100 lbf of jet thrust, 383 mph at sea level
    // and 380 mph at 10,000 ft. The other coefficients, the inertia, the control limits and the leg
    // positions are estimates. The drag is what makes that power give that speed. The two greatest lift
    // coefficients assume stalls at 21,200 lb of about 115 kt clean (not a confirmed figure), 105 kt with the
    // flaps and wheels down. The lift slope is the lifting-line value for the wing's aspect ratio of
    // 5.45, and the derivatives are ordinary ones for a straight-winged, tailed propeller aircraft.
    gearSpeed: 290,
    cd0: 0.0275,
    aero: {
      area: 33.0, span: 13.41, chord: 2.46,
      cl0: 0.15, clAlpha: 4.38, clMax: 1.333, alphaStall: 0.27, flapLift: 0.27, clElevator: 0.25,
      cdGear: 0.045, cdBomb: 0.006, induced: 0.073,
      cyBeta: -0.6, cyRudder: 0.15,
      rollBeta: -0.05, rollP: -0.45, rollR: 0.10, rollAileron: 0.11,
      pitch0: -0.02, pitchAlpha: -0.55, pitchQ: -11, pitchElevator: -1.2,
      yawBeta: 0.10, yawR: -0.18, yawP: -0.03, yawRudder: -0.08, yawAileron: 0.006,
      coordination: 1, elevatorGain: 0.5, pullArrest: 0,
    },
    inertia: { pitch: 56000, yaw: 82000, roll: 32000 },
    limits: {
      pull: { g: 7, rate: 0.35 }, push: { g: 3.5, rate: 0.5 },
      roll: { rate: 1.9, speed: 110, stores: 0.15, gear: 0.35 }, breaks: [10, -5],
    },
    // A tail-dragger: the mains stand ahead of the centre of mass and the tail wheel holds the nose up
    // about nine degrees, which is what keeps the four-metre propeller off the ground.
    gear: {
      tailwheel: true, brake: 0.45, steer: 1,
      legs: [
        { x: 0, y: -1.34, z: 5.3, belly: 0, k: 250000, share: 0.24 },
        { x: -2.2, y: -2.4, z: -1.3, belly: -1.15, k: 340000, share: 0.38 },
        { x: 2.2, y: -2.4, z: -1.3, belly: -1.15, k: 340000, share: 0.38 },
      ],
    },
    tips: [[0, 0, -5.5], [0, -1.98, -4.92, 0.12], [-6.7, -0.17, 0.05], [6.7, -0.17, 0.05]],
    // The propeller turns 3,560 shp into thrust at 80 per cent, up to what its disc can pull standing
    // still; the jet pipe adds 1,100 lbf.
    thrust(spool, reheat, speed, mach, thrustScale) {
      return (Math.min(42000, 2124000 / Math.max(40, speed)) + 4893) * (0.015 + 0.985 * Math.min(1, spool)) * thrustScale;
    },
    gun: { period: 0.08, speed: 840, muzzles: [-2.55, -2, 2, 2.55], wing: true,
      ports: [[-2.89, -0.539, -1.355], [-2.33, -0.567, -1.424], [2.33, -0.567, -1.424], [2.89, -0.539, -1.355]] },
    store: { name: 'TORPEDO', asset: 'torpedo17', torpedo: true, away: 'TORPEDO AWAY' },
    designator: false,
    rockets: true,
    separateModel: true,
    keepInPicture: true,
    skins: false,
    help: {
      gun: 'Four wing-mounted Hispano cannons',
      bomb: 'Release torpedo, low and level over water',
      seeker: null,
      missile: 'Fire a rocket',
    },
    text: { noDesignator: 'NO LASER ON THE WYVERN' },
  },
};

// The Typhoon is the default: a Flight made without a name, or with one this table does not know,
// has always flown as one.
export const DEFAULT_AIRFRAME = 'typhoon';

export function specOf(airframe) {
  return Object.hasOwn(SPECS, airframe) ? SPECS[airframe] : SPECS[DEFAULT_AIRFRAME];
}

// The mass at a given number of bombs still on the aircraft.
export function massWith(spec, bombs) {
  return spec.mass.base + spec.mass.perBomb * bombs;
}
