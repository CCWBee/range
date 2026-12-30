// The settings the game cannot work out for itself: how far a hand has to move and whether a controller rumbles, on the pause screen,
// and how much is drawn, on the start screen. The first two are remembered in the browser; the last is part of the address, since
// another level is another load.
import { stage } from '../../src/stage.js';

const $ = (id) => document.getElementById(id), KEY = 'range.sensitivity', RUMBLE = 'range.rumble', LEAST = .5, MOST = 2;
export const sensible = (value) => { const n = Number(value); return n >= LEAST && n <= MOST ? n : 1; };

export function bindSettings({ input, view, setLevel, rumble }, store) {
  const slider = $('sensitivity'), set = (value) => { input.sensitivity = sensible(value); slider.value = String(input.sensitivity); };
  try { set(store()?.getItem(KEY)); } catch { set(1); }
  const keep = () => { try { store()?.setItem(KEY, String(input.sensitivity)); } catch { /* it holds until the page goes */ } };
  slider.addEventListener('input', () => { set(slider.value); keep(); });
  // The browser's own slider judges a finger's way by the page's axes, and in a picture turned a quarter takes a drag along it for a
  // scroll. There the finger is followed here, along the picture.
  let finger = null;
  const follow = (event) => {
    const box = stage.box(slider), thumb = 22, part = (stage.point(event).x - box.left - thumb / 2) / (box.width - thumb);
    set(Math.round((LEAST + Math.min(1, Math.max(0, part)) * (MOST - LEAST)) * 10) / 10); keep();
  };
  slider.addEventListener('pointerdown', (event) => { if (stage.turn % 180) finger = event.pointerId; });
  slider.addEventListener('pointermove', (event) => { if (event.pointerId === finger) follow(event); });
  for (const end of ['pointerup', 'pointercancel']) slider.addEventListener(end, (event) => { if (event.pointerId === finger) finger = null; });

  // Shown only while the controller last in use has motors.
  if (rumble) {
    const button = $('rumbleSwitch'), put = (on) => { rumble.set(on); button.setAttribute('aria-checked', String(on)); $('rumbleState').textContent = on ? 'ON' : 'OFF'; };
    let on = true; try { on = store()?.getItem(RUMBLE) !== 'off'; } catch { /* as at first */ }
    put(on); button.hidden = !rumble.able; rumble.onAble = (able) => { button.hidden = !able; };
    button.addEventListener('click', () => { put(!rumble.wanted); try { store()?.setItem(RUMBLE, rumble.wanted ? 'on' : 'off'); } catch { /* it holds until the page goes */ } });
  }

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
