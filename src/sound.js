// RANGE sound toggle: one writer for the state, so the desktop's SOUND button, the phone's SOUND cap
// and the M key cannot disagree. Kept out of main.js so a test can drive it with the real Input and
// Audio and stand-in buttons.
//
// The label is what pressing the button does, so it carries no pressed state.
export function bindSound(audio, input, buttons) {
  const set = (muted) => {
    for (const button of buttons) button.textContent = muted ? 'UNMUTE' : 'MUTE';
  };
  const toggle = () => { const muted = audio.toggleMute(); set(muted); return muted; };
  for (const button of buttons) button.onclick = toggle;
  input.on('mute', toggle);
  return { set, toggle };
}
