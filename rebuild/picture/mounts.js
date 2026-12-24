// Where things hang on the aircraft, in metres from its middle: x to the right, y up, z towards the tail. A new airframe
// brings its own numbers here and nothing else has to know. They are the model's own, listed under `mounts` in `data/jet.json`,
// which the tests hold them to; the bombs are in the order they go.
export const MOUNTS = {
  bombs: [[-2.4, -.50, .75], [2.4, -.50, .75], [-3.55, -.53, 1.85], [3.55, -.53, 1.85]],
  missiles: [[-4.65, -.45, 2.3], [4.65, -.45, 2.3]],
  // The middle of each jet pipe's mouth, and where the flame starts.
  pipes: [[-.50, -.06, 6.20], [.50, -.06, 6.20]], flame: -.12,
};
