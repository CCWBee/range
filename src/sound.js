// RANGE sound toggle: one writer for the state, so the desktop's SOUND button, the phone's SOUND cap
// and the M key cannot disagree. Kept out of main.js so a test can drive it with the real Input and
// Audio and stand-in buttons.
//
// aria-pressed is true while the sound is on, which is what the visible words say (SOUND ON).
export function bindSound(audio, input, buttons) {
  const set = (muted) => {
    for (const button of buttons) {
      button.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
      button.setAttribute('aria-pressed', String(!muted));
    }
  };
  const toggle = () => { const muted = audio.toggleMute(); set(muted); return muted; };
  for (const button of buttons) button.onclick = toggle;
  input.on('mute', toggle);
  return { set, toggle };
}
