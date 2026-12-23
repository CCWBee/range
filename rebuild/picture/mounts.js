// Where things hang on the aircraft, in metres from its middle: x to the right, y up, z towards the tail. A new airframe
// brings its own numbers here and nothing else has to know.
export const MOUNTS = {
  bombs: [[-2.4, -1.036, .75], [2.4, -1.036, .75], [-3.55, -.981, 1.85], [3.55, -.981, 1.85]],
  missiles: [[-4.65, -.857, 2.8], [4.65, -.857, 2.8]],
  // The middle of each jet pipe's mouth, how wide it is, and where the flame starts.
  pipes: [[-.576, -.023, 6.42], [.576, -.023, 6.42]], pipe: .40, flame: -.30,
};
