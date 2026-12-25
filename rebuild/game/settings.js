// The two settings the game cannot work out for itself: how far a hand has to move, on the pause screen, and how much is drawn,
// on the start screen. The first is remembered in the browser; the second is part of the address, since another level is another load.
const $ = (id) => document.getElementById(id), KEY = 'range.sensitivity', LEAST = .5, MOST = 2;
export const sensible = (value) => { const n = Number(value); return n >= LEAST && n <= MOST ? n : 1; };

export function bindSettings({ input, view, setLevel }, store) {
  const slider = $('sensitivity'), set = (value) => { input.sensitivity = sensible(value); slider.value = String(input.sensitivity); };
  try { set(store()?.getItem(KEY)); } catch { set(1); }
  slider.addEventListener('input', () => { set(slider.value); try { store()?.setItem(KEY, String(input.sensitivity)); } catch { /* it holds until the page goes */ } });

  const row = $('detailSwitch'), ends = [['detailHigh', 'desktop'], ['detailLow', 'phone']], now = view.mobile ? 1 : 0;
  row.classList.toggle('on', now === 1);
  ends.forEach(([id], i) => { $(id).setAttribute('aria-checked', String(i === now)); $(id).tabIndex = i === now ? 0 : -1; });
  const choose = (i) => { if (i !== now) setLevel(ends[i][1]); };
  // A press on the slot turns it over; a press on a word chooses that word.
  row.addEventListener('click', (event) => { const i = ends.findIndex(([id]) => id === event.target.id); choose(i < 0 ? 1 - now : i); });
  row.addEventListener('keydown', (event) => { const i = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? 0 : -1; if (i >= 0) { event.preventDefault(); choose(i); } });
}

// The shell says it is ready with a class on the body, and has put itself on the window by the time a watcher hears of it.
if (typeof MutationObserver !== 'undefined') {
  const ready = () => document.body.classList.contains('ready') && window.range, go = () => bindSettings(window.range, () => window.localStorage);
  if (ready()) go(); else { const watch = new MutationObserver(() => { if (ready()) { watch.disconnect(); go(); } }); watch.observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
}
