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
//   propeller     a piston engine: the touch lever shows MAX not MIL, and the props turn
//   bombs, rounds the stores a sortie starts with, and the size of the reload
//   mass          kilograms: `base` empty of bombs plus `perBomb` for each one still carried
//   cd0           zero-lift drag coefficient, before the gear, airbrake and bombs add theirs
//   thrust(...)   newtons from the engine's spool and reheat state, speed, mach and density
//   gun           `period` seconds between shots, `speed` muzzle velocity in m/s, `muzzles` the
//                 lateral offsets of each barrel; `wing` mounts them in the wings and converges
//                 them 400 m ahead, otherwise one shot leaves the nose along the line of flight
//   store         the heavy store on keys 2 and 3: its cap's `name`, its mesh `asset`, whether it
//                 is a `torpedo` (unguided, called by its own name) or a laser-guided Paveway, and
//                 the `reloaded` notice
//   designator    carries a laser designator, so L and the BOMB cap designate
//   rockets       fires RP-3 rockets in place of the heat-seeking missile
//   separateModel its mesh is a group of its own, not the Typhoon's parts (src/aircraft.js)
//   skins         the intro's grey and heritage skin switch applies
//   help          the desktop help sheet's wording for the weapon keys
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
    cd0: 0.021,
    thrust(spool, reheat, speed, mach, thrustScale) {
      return 120000 * (0.04 + 0.96 * Math.min(spool, 1)) * thrustScale * (1 + 0.25 * mach)
        + 60000 * reheat * thrustScale * (1 + 0.4 * mach);
    },
    gun: { period: 0.065, speed: 1020, muzzles: [0], wing: false },
    store: { name: 'BOMB', asset: 'bomb', torpedo: false, reloaded: 'PAVEWAYS RELOADED', away: null },
    designator: true,
    rockets: false,
    separateModel: false,
    skins: true,
    help: {
      gun: '27 mm cannon',
      bomb: 'Release Paveway',
      seeker: 'Heat-seeking missile sensor on / off',
      missile: 'Launch locked heat-seeking missile',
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
    cd0: 0.035,
    thrust(spool, reheat, speed, mach, thrustScale) {
      return Math.min(42000, 2700000 / Math.max(40, speed)) * (0.015 + 0.985 * Math.min(1, spool)) * thrustScale;
    },
    gun: { period: 0.08, speed: 840, muzzles: [-2.55, -2, 2, 2.55], wing: true },
    store: { name: 'TORPEDO', asset: 'torpedo17', torpedo: true, reloaded: 'TORPEDO RELOADED', away: 'TORPEDO AWAY' },
    designator: false,
    rockets: true,
    separateModel: true,
    skins: false,
    help: {
      gun: 'Four wing-mounted Hispano cannons',
      bomb: 'Release torpedo, low and level over water',
      seeker: 'Fire RP-3 rocket',
      missile: 'Fire RP-3 rocket, no lock needed',
    },
    text: { noDesignator: 'NO DESIGNATOR ON THE WYVERN' },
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
