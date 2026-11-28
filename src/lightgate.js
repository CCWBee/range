// RANGE light gate: three.js r160's lights_fragment_begin runs the full BRDF for every point and spot
// light in the scene and only then lets a zero colour make it vanish: getPointLightInfo and
// getSpotLightInfo already compute `directLight.visible`, and the two loops ignore it. The scene
// declares four such lights that are almost always off on the desktop and three on the phone (the
// reheat light and landing light in src/aircraft.js, the blast lights in src/effects.js), so every
// lit fragment paid for three or four BRDFs that add nothing. Gating the call on the flag skips them and, since a light
// that is not visible has a zero colour, changes no pixel.
//
// The directional loop is left alone: its light is always visible. The chunk is patched once, before
// the first material compiles, and the replace count is asserted, so a three.js upgrade that moves
// the text fails loudly here instead of silently dropping the saving.
const CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

// Pure: the chunk text in, the gated text out. The point loop comes first in the chunk, then the
// spot loop, then the directional one, which is the one left as it was.
export function gateChunk(chunk) {
  const parts = chunk.split(CALL);
  if (parts.length !== 4) throw new Error(`lights_fragment_begin: expected 3 RE_Direct calls, found ${parts.length - 1}`);
  return parts[0] + 'if ( directLight.visible ) ' + CALL + parts[1] + 'if ( directLight.visible ) ' + CALL + parts[2] + CALL + parts[3];
}

// Returns true once the patch is in. Idempotent: a chunk that already carries it is left alone.
export function installLightGate(ShaderChunk) {
  const chunk = ShaderChunk.lights_fragment_begin;
  if (chunk.includes('if ( directLight.visible ) ' + CALL)) return false;
  ShaderChunk.lights_fragment_begin = gateChunk(chunk);
  return true;
}
