// RANGE bootstrap: opens the view, wires the modules together, runs the fixed-step loop and exposes
// window.range for staging, metrics and benchmarking. What draws is behind View (view.js).
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Instructor, aimFromAngles } from '../control.js';
import { View } from './view.js';
import { Effects } from './effects.js';
import { ChaseCamera, MunitionCamera, WeaponCap, openSurface } from './camera.js';
import { Rooftops } from './rooftops.js';
import { Input } from './input.js';
import { Hud, stopScreen, CHANGE_AIRCRAFT } from './hud.js';
import { Audio } from './audio.js';
import { Engagement, brimstoneStep } from './engagement.js';
import { Touch, autoGear, pressGear, seekerPress, chosenMode } from './touch.js';
import { nextPixelRatio } from './quality.js';
import { DeskSizes, Pace, Sizes, WorkClock } from './pace.js';
import { Sim, STEP } from './sim.js';
import { SPECS } from './airframes.js';
import { bindSound } from './sound.js';
import { Card } from './card.js';
import { PadLink, padInUse } from './pad.js';
import { Rumble } from './rumble.js';
import { AIRPORT } from './airport.js';
import { stage as screenStage } from './stage.js';

const $ = (id) => document.getElementById(id);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SHOW_FPS = new URLSearchParams(location.search).has('fps');
const weaponCap = new WeaponCap();

const canvas = $('view');
// A failure while loading or building the world must say so, rather than leave the intro up with a
// disabled ENTER for ever: a module that throws before its last line never hides #loading. After
// start-up the same events only reach the console.
let started = false;
// The one failure with its own wording: no WebGL 2. It throws to stop the module, which raises the
// error event below, and without this flag the generic box repainted over it with the raw error and
// a RELOAD button that cannot help a blocklisted GPU.
let webglMissing = false;
function showStartFailure(message) {
  if (started || webglMissing) return;
  window.RANGE_FAILURE(message);
}
// The page watches for a failure until this module runs (index.html, start-failure).
window.removeEventListener('error', window.RANGE_LOAD_ERROR, true);
addEventListener('error', (event) => showStartFailure(event.message || 'A script error stopped the loader.'));
addEventListener('unhandledrejection', (event) => showStartFailure(event.reason?.message || String(event.reason)));
// The render tier: the phone's in touch mode or when asked for, the desktop's when that is asked for.
const query = new URLSearchParams(location.search), touchWanted = Touch.wanted();
const MOBILE = query.get('tier') === 'desktop' ? false : touchWanted || ['mobile', 'phone'].includes(query.get('tier'));
let view;
try {
  view = new View(canvas, { mobile: MOBILE });
} catch (error) {
  webglMissing = true;
  window.RANGE_FAILURE(error.message, 'This browser cannot run RANGE. Turn on hardware acceleration in its settings, or try another browser.', false);
  throw error;
}
const { renderer } = view;
// A view whose page turns its own picture against a phone being turned says so. Before anything is measured.
if (touchWanted && view.turns) screenStage.allow();
const basePixelRatio = () => Math.min(devicePixelRatio, view.mostRatio);
// A phone whose view asks for it paces frames and sizes them according to measured work (pace.js).
const pace = view.paced ? new Pace({ cap: query.get('pace') !== 'off' }) : null;
const sizes = pace ? new Sizes({ most: basePixelRatio(), hold: Number(query.get('size')) || null })
  : view.sized ? new DeskSizes({ most: basePixelRatio(), least: view.leastRatio, hold: Number(query.get('size')) || null }) : null;
const work = sizes ? new WorkClock(renderer.getContext(), (ms) => sizes.work(ms)) : null;
let pixelRatio = sizes ? sizes.size : basePixelRatio();
let fitted = '', fittedRatio = 0;
const pictureSize = () => `${screenStage.width}x${screenStage.height}`;
const fit = () => { fitted = pictureSize(); fittedRatio = pixelRatio; view.resize(screenStage.width, screenStage.height, pixelRatio); };
fit();

const flight = new Flight();
const instructor = new Instructor();
const audio = new Audio();
const input = new Input(canvas);
const hud = new Hud();

// The load gauge (index.html, load-gauge). The view reports its own stages, and gives the page a frame between them.
const gauge = (fraction, text) => window.RANGE_GAUGE?.(fraction, text);
const chase = new ChaseCamera(screenStage.width / screenStage.height);
const camera = chase.camera;
const [startLoad, built, warm] = view.progress || [.5, .86, .88];
const loading = view.load({ camera, report: (fraction, text) => gauge(startLoad + (built - startLoad) * fraction, text) });
// The phone's card for the sound, for a view that asks for one. Made before the sound context, and listening while the page still loads.
const card = view.card ? new Card({
  sound: () => audio.context || audio.opened, pause: () => { input.setPaused(true); input.exitLock(); },
  state: () => (started ? { running, paused: input.paused, tour: !!tour, over: flight.crashed || !!hud.end } : {}),
  silent: touchWanted ? () => new (window.AudioContext || window.webkitAudioContext)() : null,
}) : null;
if (card) document.addEventListener('visibilitychange', () => card.hidden(document.hidden));
audio.open(); await loading;
const { library, scene, aircraft } = view;
const effects = new Effects(library, scene, view.quadGeometry, audio, { tier: MOBILE ? 'mobile' : 'desktop' });
const engagement = new Engagement(library,scene,effects,aircraft,audio);
const rumble = new Rumble({ flight, effects, engagement }, padInUse);   // a controller's motors
view.begin({ effects, engagement, flight });
// The touch layer exists only on a coarse-pointer device or under ?touch=1; the class on body
// switches the intro copy and the HUD layout before the sortie starts.
const touch = touchWanted ? new Touch(input, canvas) : null;
engagement.touch = !!touch;
// A page whose caps and weapon list say to hold marks its body, and the line at the foot then leaves it out.
engagement.watchSaid = document.body.dataset.watch !== undefined;
if (touch) document.body.classList.add('touch');

// A game controller, once one is touched: it flies, works the weapons and walks the menus.
const pad = new PadLink({ input, touch, audio, hud, flight, instructor, game: {
  running: () => running, touring: () => !!tour, lost: () => contextLost,
  seeker: () => { if (armed()) flight.spec.rockets ? engagement.launchRocket(flight) : seekerPress(engagement, flight); },
  bomb: () => { if (armed()) effects.dropBomb(flight, aircraft); },
  salvo: () => salvoFire(),
  endTour: () => endTour(), tourGo: (way) => tourGo(way), tourLook: (right, up, dt) => tour?.look.lean(right, up, dt), repaint: () => setPauseUi(true),
} });

const rooftops = new Rooftops(library, MOBILE ? 'mobile' : 'desktop');
const munitionCamera = new MunitionCamera((x, z) => Math.max(openSurface(x, z), rooftops.height(x, z)), () => [...engagement.airTargets, ...effects.targets]);

// A lost WebGL context (a phone backgrounded under memory pressure, a driver reset) leaves three.js
// skipping every render: before this the canvas went black under a live HUD while the sortie flew
// on unseen. Pause, say so, and once the browser gives a context back wait for the view to fill it again,
// which can take seconds. A second loss while it does leaves the work to its own restore.
let contextLost = false, contextTimer = 0, losses = 0;
function viewGone() {
  hud.setStatus('GRAPHICS LOST<small>The browser did not restore the view.</small><button type="button" class="key" id="reloadView">RELOAD</button>');
  $('reloadView').onclick = () => { input.allowLeave(); location.reload(); };
}
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  contextLost = true;
  losses++;
  endTour(); view.lost(); work?.forget();
  input.suspended = true;
  // Out of the lock as well, or the click that resumes after the restore would be a gun event.
  if (running) { input.setPaused(true); input.exitLock(); }
  hud.setStatus('GRAPHICS RESET<small>Restoring the view.</small>');
  clearTimeout(contextTimer);
  contextTimer = setTimeout(() => { if (contextLost) viewGone(); }, 5000);
}, false);
canvas.addEventListener('webglcontextrestored', async () => {
  clearTimeout(contextTimer);
  const loss = losses;
  try { if (!await view.restore() || loss !== losses) return; } catch (error) { console.error(error); if (loss === losses) viewGone(); return; }
  contextLost = false;
  input.suspended = false;
  fit();
  pace?.measure();
  // setPauseUi returns early on the intro, so the reset line is cleared here first; mid-sortie it
  // then puts the paused screen back, since the loss paused the sortie.
  hud.setStatus('');
  setPauseUi(input.paused);
}, false);

let running = false;
let elapsed = 0;
const sim = new Sim();
let hudTimer = 0, wrecked = false;
let hudWritten = false;
let lastFrame = performance.now();
let stressed = false;
// A staged frame is held: nothing steps, so a staged weapon state survives to the screenshot.
// Any genuine pause or resume clears it, because setPauseUi is the one place the state changes.
let staged = false;
let frameErrors = 0;
const frameTimes = [];

// Adaptive resolution: every two seconds of play the pixel ratio steps by 0.1 towards whatever
// src/quality.js decides from the last 120 frames, with a per-tier floor of 1.0 on a phone and 0.6
// on a desktop. Off while stressed, since that mode fixes the ratio to measure headroom, and idle
// while paused. The thresholds are measured against the window's own median, not against absolute
// milliseconds: a 60 Hz phone can never report a p95 under 9 ms, so the old recovery branch was
// unreachable and the first rough patch took the phone to 0.6 for the rest of the sortie.
let ratioTimer = 0, ratioLean = 0;
function adaptResolution(dt) {
  ratioTimer += dt;
  if (stressed || ratioTimer < 2 || frameTimes.length < 60) return;
  ratioTimer = 0;
  const next = nextPixelRatio(frameTimes.slice(-120), pixelRatio, basePixelRatio(), view.leastRatio);
  const lean = Math.sign(next - pixelRatio);
  // Two decisions in a row the same way before a step, so a window sitting on a threshold does not
  // ping-pong the ratio: every step reallocates the MSAA scene target and both bloom targets.
  if (!lean || lean !== ratioLean) { ratioLean = lean; return; }
  ratioLean = 0;
  pixelRatio = next;
  fit();
}

// ------------------------------------------------------------------------------- actions

function start() {
  // ENTER lights only once the warm-up is done; Enter on the keyboard must not start sooner.
  if (running || $('start').disabled) return;
  sizes?.again();
  running = true;
  input.running = true;
  introAway();
  $('buttons').classList.remove('hidden');
  hud.show();
  audio.start();
  audio.stand();
  card?.enter(aircraft.type || 'typhoon');
  const stood = camera.clone();
  chase.update(1 / 60, flight, null, true, true);
  input.worldAim = camera.getWorldDirection(V3());
  if (view.enters && !matchMedia('(prefers-reduced-motion: reduce)').matches) chase.enter(stood, flight);
}

// The first screen's panel, there or not; and going, while the eye goes round to the aircraft.
let panelTimer = 0;
function intro(there) {
  clearTimeout(panelTimer);
  for (const e of [$('intro'), $('veil')]) { e.classList.toggle('hidden', !there); e.inert = false; }
  document.body.classList.remove('entering');
}
function introAway() {
  if (!view.enters) { intro(false); return; }
  $('intro').inert = true; document.body.classList.add('entering');
  panelTimer = setTimeout(() => intro(false), 700);
}

// ENTER, by the button or the key. The portrait check goes after start(), because the touch layer's
// pause handler needs the sortie running to take it, and a page that loaded in portrait fires no
// orientation change event.
function launch() {
  if (running || $('start').disabled) return;
  touch?.enter();
  start();
  touch?.pauseIfPortrait();
}

let told = false;
// Whether the next press of the weapon's control sends one to every boxed target, and what the controls sheet then says of it.
const salvoFire = () => engagement.salvo && !flight.spec.store.torpedo;
const bombHelp = () => (salvoFire() ? 'Fire at boxed targets' : flight.spec.help.bomb);
function reset() {
  endTour(); if (running) intro(false);
  told = false;
  view.changed(true); sizes?.again();
  flight.reset();
  instructor.mode = 'assist';
  instructor.stallLatched = false;
  effects.reset();
  engagement.reset();
  showMode();
  aircraft.resetStores();
  input.letGo();
  input.centreCursor();
  input.devCamera = false;
  input.devPosition = null;
  input.zoomHeld = false;
  input.restore();
  weaponCap.release();
  munitionCamera.reset();
  touch?.reset();
  pad.reset();
  input.setPaused(false);
  hud.reset();
  hudTimer = .1;   // the readouts are written in the new sortie's first picture
  sim.reset();
  chase.update(1 / 60, flight, null, running, true);
}

function setPauseUi(paused) {
  if (paused) { rumble.stop(); effects.holdFire(); }   // now: a hidden page draws no further frame, and a launch half made ends
  if (!paused) endTour();
  staged = false;
  view.changed();
  if (!running) return;
  audio.update(flight,paused);
  if(paused)audio.seeker(false,false,false);
  if (contextLost) return; // the graphics message stays until the view is back
  if (hud.end) return; // the sortie's end screen stands, paused or not
  if (!paused || flight.crashed) { hud.setStatus(''); return; }
  hud.setStatus(stopScreen('PAUSED', pad.said, [{ id: 'resume', label: 'RESUME', main: true }, ...(view.tour ? [{ id: 'startTour', label: 'ISLAND TOUR' }] : []), ...(pad.used ? [{ id: 'padSheet', label: 'CONTROLS' }] : []), CHANGE_AIRCRAFT]));
  fitRow();
  $('resume')?.focus();
}

// A narrow pause row breaks to a second one, and the page moves what stands under it.
function fitRow() {
  const first = $('resume'), last = first?.parentElement?.lastElementChild;
  last?.classList.toggle('under', last.offsetTop >= first.offsetTop + first.offsetHeight);
}

// The island tour: from the first screen or the pause screen the eye goes round the island on its own way (view.tour) and round again, until any click or
// tap, Escape or P. A drag only looks round, and the arrows go from place to place. A flight stays paused all the while and one not begun is not begun, and nothing of it is touched, so what comes back is the same screen.
let tour = null, refit = false;
const tourHands = new Map();   // the fingers down on it, or the mouse
const TOUR_WAIT = 4;   // seconds at the most behind the dark for the ground of a view
const TOUR_DRAG = 8;   // pixels a finger or the mouse has moved before it is a drag and no longer a tap
const TOUR_DARK = .4;  // seconds in which it grows dark before the eye goes elsewhere
function startTour() {
  if (tour || !view.tour || contextLost || (running ? !input.paused || hud.end || flight.crashed : $('start').disabled)) return;
  // The press that opens it from the first screen may be the first of all, and a browser gives sound only to a press.
  if (!running) { audio.start(); card?.enter(aircraft.type || 'typhoon'); }
  tour = { since: performance.now(), look: view.tour.look(), to: -1, trip: null, dusk: 0, time: 0, waited: 0, open: false, name: '', clock: elapsed, eye: camera.position.clone(), turn: camera.quaternion.clone(), lens: camera.fov, sizes: sizes?.keep() };
  view.alone(true); sizes?.again(); card?.count(0);
  document.body.classList.add('touring');
  $('tour').className = '';
  $('endTour').focus({ preventScroll: true });
  touch?.syncWakeLock(false, true);   // nothing touches the screen from here on
}

// To the place before or after: on along the way where that is soon done, and otherwise through the dark.
function tourGo(way) {
  if (!tour) return;
  tour.to = view.tour.beside(tour.time, way, tour.to); if (!tour.look.held) tour.look.release();   // a view still held turned stays turned
  if (!tour.open) { tourLand(); return; }
  if (tour.dusk) return;
  const trip = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : view.tour.trip(tour.time, tour.to, tour.trip?.rate);
  if (trip) tour.trip = trip; else { tour.dusk = TOUR_DARK; $('tour').classList.remove('open'); }
}

// Behind the dark the eye is put down at the place, and the ground there is waited for.
function tourLand() {
  tour.time = view.tour.comes(tour.time, tour.to); tour.trip = null; tour.dusk = tour.waited = 0; tour.open = false; if (!tour.look.held) tour.look.turn(0, 0);
  view.unveil(false);
}

function endTour() {
  if (!tour) return;
  tourHands.clear();
  camera.position.copy(tour.eye); camera.quaternion.copy(tour.turn); camera.fov = tour.lens; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  // The drawing size goes back too, before the next picture and not now, or the screen would show an empty one.
  if (tour.sizes) { tour.sizes(); work.forget(); refit = pixelRatio !== sizes.size; }
  tour = null;
  view.alone(false); view.changed();
  audio.update(flight, true);
  touch?.syncWakeLock(input.paused || contextLost);
  document.body.classList.remove('touring');
  // It lies over the screen it was opened from a moment longer, or the second tap of two would press what is under it. A tap that waited behind a slow picture comes in before the next is drawn.
  $('tour').className = 'over'; $('tourName').textContent = '';
  setTimeout(() => requestAnimationFrame(() => { if (!tour) $('tour').className = 'hidden'; }), 450);
  $(running ? 'startTour' : 'menuTour')?.focus({ preventScroll: true });
}

function tourFrame(dt) {
  if (!tour.open && tour.waited > 0 && (view.whole || tour.waited > TOUR_WAIT)) { tour.open = true; view.unveil(); $('tour').classList.add('open'); }
  if (!tour.open) tour.waited += dt;
  else if (tour.trip) { tour.time = tour.trip.step(dt); if (tour.trip.done) tour.trip = null; }
  else tour.time += dt;
  tour.look.step(dt);
  // Only once nothing can be seen through it.
  if (tour.dusk && (tour.dusk = Math.max(1e-6, tour.dusk - dt)) < 1e-5 && getComputedStyle($('tour'), '::before').opacity > .99) tourLand();
  if (tour.open && !tour.trip && !tour.dusk) tour.to = -1;
  tour.clock += dt;
  const { x, y, z } = camera.position; view.tour.place(camera, tour.time, tour.look);
  if (tour.dusk) view.foresee(view.tour.sights[tour.to].at, tour.look.held ? tour.look : null, 0); else view.foresee(tour.time, tour.look, tour.trip?.rate);
  const name = tour.to >= 0 ? view.tour.sights[tour.to].name : tour.open ? view.tour.named(tour.time) : '';
  if (name !== tour.name) { tour.name = name; if (name) $('tourName').textContent = name; $('tourName').classList.toggle('shown', !!name); }
  const speed = dt > 0 && tour.open ? Math.min(250, Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z) / dt) : 0;
  audio.glide(speed);
  view.draw({ dt, elapsed: tour.clock, flight, camera, stepped: false, lag: 0, hitFlash: 0 });
}

// A new sortie from a stop screen or the R key, with the controls taken back if the screen had them.
function flyAgain() {
  reset();
  input.requestLock();
}

// The two-position switch is independent of firing and holding to follow.
function showMode() {
  const available = flight.spec.store.asset === 'brimstone';
  const cap = $('salvoMode');
  cap.hidden = !available;
  for (const label of document.querySelectorAll('.modeHelp')) label.hidden = !available;
  cap.classList.toggle('multiple', salvoFire());
  cap.setAttribute('aria-pressed', String(salvoFire()));
  if ($('modeKey')) {
    $('modeKey').hidden = !available;
    $('modeName').textContent = salvoFire() ? 'SALVO' : 'SINGLE';
  }
  $('bombHelp').textContent = bombHelp();
  if ($('padBomb')) $('padBomb').textContent = bombHelp();
}

// Choosing the mode already set leaves the boxes and the hint as they are.
function changeMode(word) {
  if (!running || input.paused || input.devCamera || flight.crashed || hud.end || flight.spec.store.asset !== 'brimstone') return;
  const salvo = chosenMode(engagement.salvo, word);
  if (salvo === engagement.salvo) return;
  engagement.salvo = salvo;
  engagement.boxed.length = 0;
  engagement.seek(flight);
  hudTimer = .1; // Refresh the control hint on the same frame as the switch.
  showMode();
}

// The stop screens' buttons are rewritten with their screen, so one listener on their box serves them.
const STOP_ACTIONS = {
  resume: () => (touch?.active ? touch.resume() : input.requestLock()), startTour, flyAgain, returnMenu: returnToMenu, padSheet: () => hud.toggleHelp() };
$('status').addEventListener('click', (event) => STOP_ACTIONS[event.target.closest('button')?.id]?.());
// A browser makes no click of a tap while another finger is down, and the thumb that follows a weapon stays on its cap. The
// tap is taken here instead, and no click comes after it to land on whatever the next screen has in that place.
$('status').addEventListener('touchend', (event) => {
  const button = event.target.closest('button'), finger = event.changedTouches[0];
  if (!button || document.elementFromPoint(finger.clientX, finger.clientY)?.closest('button') !== button) return;
  if (event.cancelable) event.preventDefault();
  STOP_ACTIONS[button.id]?.();
});
// A key still held when a button takes the focus must not press it.
$('status').addEventListener('keydown', (event) => { if (event.repeat) event.preventDefault(); });

if (view.tour) {
  // The second click of two on the button that began it is not the one that ends it: told by when it was pressed, as a slow picture may hold it up.
  const act = (button, at) => { if (!tour) return; if (button?.id === 'tourBack') tourGo(-1); else if (button?.id === 'tourOn') tourGo(1); else if (at - tour.since > 400) endTour(); };
  // Fingers and the mouse are followed from down to up: one that has moved looks round and does nothing else, and one that has not, unless another did meanwhile, presses what
  // is under it. No click is waited for, as a browser makes none while another finger is down. `held` is the one that turns the view, and `beside` one that was down with it.
  let held = null, answered = -1e9;
  const lift = (event, press) => {
    const hand = tourHands.get(event.pointerId); if (!hand) return; tourHands.delete(event.pointerId); answered = performance.now();
    if (held === event.pointerId) { held = null; if (tour) tour.look.held = false; $('tour').classList.remove('looking'); }
    else if (press && !hand.moved && (hand.on || !hand.beside)) act(hand.on, event.timeStamp);
  };
  $('tour').addEventListener('pointerdown', (event) => { if (!tour || event.button) return; if (held === event.pointerId) held = null; /* the tour ended under it */ tourHands.set(event.pointerId, { ...screenStage.point(event), moved: false, beside: [...tourHands.values()].some((other) => other.moved), on: event.target.closest('button') }); });
  $('tour').addEventListener('mousedown', (event) => { if (!event.target.closest('button')) event.preventDefault(); }); // the focus stays on the button that has it
  window.addEventListener('pointermove', (event) => {
    const hand = tour && tourHands.get(event.pointerId); if (!hand) return;
    const { x, y } = screenStage.point(event), right = x - hand.x, down = y - hand.y;
    if (!hand.moved && Math.hypot(right, down) < TOUR_DRAG) return;
    if (event.pointerType === 'mouse' && !event.buttons) { lift(event, false); return; } // let go of outside the page
    for (const other of tourHands.values()) if (other !== hand) other.beside = true;
    hand.moved = true; hand.x = x; hand.y = y;
    if (held === null || !tourHands.has(held)) { held = event.pointerId; tour.look.held = true; $('tour').classList.add('looking'); }
    if (held === event.pointerId) tour.look.drag(right, down, event.pointerType !== 'mouse', camera.fov);
  });
  window.addEventListener('pointerup', (event) => lift(event, true));
  window.addEventListener('pointercancel', (event) => lift(event, false));
  window.addEventListener('blur', () => { for (const pointerId of [...tourHands.keys()]) lift({ pointerId }, false); });
  $('tour').addEventListener('touchend', (event) => { if (event.cancelable) event.preventDefault(); });
  // The click of a key, or of a screen reader, which has no pointer before it.
  $('tour').addEventListener('click', (event) => { if (!event.detail || performance.now() - answered > 700) act(event.target.closest('button'), event.timeStamp); });
  // A key still held when the button takes the focus must not press it.
  $('menuTour').addEventListener('keydown', (event) => { if (event.repeat) event.preventDefault(); });
  $('menuTour').onclick = startTour;
  // No key reaches the paused flight, or P would resume it and R begin it again; the sound's still answers, with no flight begun too, and the browser's own do.
  window.addEventListener('keydown', (event) => {
    const chord = event.ctrlKey || event.metaKey || event.altKey;
    if (!tour) return;
    if (event.code === 'KeyM' && !chord) { if (!running && !event.repeat) input.fire('mute'); return; }
    event.stopImmediatePropagation();
    if (chord) return;
    if (event.repeat) event.preventDefault();
    else if (event.code === 'Escape' || event.code === 'KeyP') { event.preventDefault(); endTour(); }
    else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') { event.preventDefault(); tourGo(event.code === 'ArrowLeft' ? -1 : 1); }
  }, true);
}

function returnToMenu() {
  running = false;
  input.running = false;
  input.exitLock();
  input.virtualLock = false;
  input.padLock = false;
  input.keys.clear();
  input.gunHeld = false;
  input.touchLook = false;
  if (touch) { touch.active = false; touch.syncWakeLock(true); }
  reset();
  staged = false;
  audio.update(flight, true);
  audio.seeker(false, false, false);
  $('hud').classList.add('hidden');
  $('touch').classList.add('hidden');
  $('buttons').classList.add('hidden');
  hud.toggleHelp(false);
  intro(true);
  $('start').focus();
}

input.on('pause', setPauseUi);
// The Enter key flies from the first screen, but on the tour's button it is that button's.
input.on('start', () => { if (document.activeElement?.id !== 'menuTour') launch(); });
// Weapons answer while the sortie runs and the player is in the aircraft, not from the map camera.
const armed = () => input.locked && !input.paused && !input.devCamera;
input.on('mode', changeMode);
input.on('bomb', () => { if (armed()) effects.dropBomb(flight, aircraft); });
input.on('gear', () => { if (armed()) pressGear(flight); });
input.on('camera', () => { if (!input.paused) chase.toggle(); });
input.on('seeker',()=>{if(armed())flight.spec.rockets?engagement.launchRocket(flight):engagement.toggleSeeker(flight);});
input.on('missile',()=>{if(armed())engagement.launch(flight);});
input.on('target',()=>{if(armed())engagement.select(flight,input.aimState);});
input.on('restart', () => { if (contextLost) return; if (input.locked) reset(); else flyAgain(); });
input.on('help', () => hud.toggleHelp());
input.on('devCamera', () => { input.devCamera = !input.devCamera; input.pendingMouse.set(0,0); });

// One writer for the skin, so the select, the switch and the aircraft cannot disagree. The choice
// lives in aircraft.skinName for the life of the page: no localStorage, so it is the session and
// nothing longer. The skinName guard is what makes a drag cheap: the commit fires as the knob
// crosses the middle, and setSkin at src/aircraft.js caches the cloned texture.
const SKINS = ['grey', 'heritage'];
const SKIN_LEGENDS = [['skinGrey', 'grey'], ['skinHeritage', 'heritage']];
function setSkin(name) {
  if (!SKINS.includes(name) || name === aircraft.skinName || !aircraft.setSkin(name)) return false;
  $('skinChoice').value = name;
  setSwitch('skinSwitch', SKIN_LEGENDS, name);
  return true;
}

// One writer for the airframe, on the same terms. It is an intro decision: the switch is inert
// once the sortie runs, and the skin switch hides for the Wyvern, whose paint is its own.
const AIRFRAMES = Object.keys(SPECS).filter((type) => view.airframes.includes(type));
const AIRFRAME_LEGENDS = [['aircraftTyphoon', 'typhoon'], ['aircraftWyvern', 'wyvern']];
function setAircraft(type) {
  if (running || !AIRFRAMES.includes(type) || type === (aircraft.type || 'typhoon') || !aircraft.setType(type)) return false;
  flight.airframe = type; reset();
  card?.show(type);
  setSwitch('aircraftSwitch', AIRFRAME_LEGENDS, type);
  const spec = SPECS[type];
  $('skinSwitch').style.display = spec.skins && view.skins ? '' : 'none';
  $('gunHelp').textContent = spec.help.gun;
  $('seekerHelp').textContent = spec.help.seeker || '';
  $('missileHelp').textContent = spec.help.missile;
  for (const id of ['seekerKeys', 'seekerHelp']) $(id).hidden = !spec.help.seeker;
  $('missileKeys').textContent = spec.help.seeker ? '5 or /' : 'Alt + X, 5 or /';
  return true;
}

// The knob's position is the state (`on` puts it at the second legend), aria-checked carries it,
// and focus follows it with a roving tabindex.
function setSwitch(id, legends, value) {
  $(id).classList.toggle('on', value === legends[1][1]);
  for (const [legendId, wanted] of legends) {
    $(legendId).setAttribute('aria-checked', String(value === wanted));
    $(legendId).tabIndex = value === wanted ? 0 : -1;
  }
}

// A switch: a click on either legend, a press anywhere on the 44 px row, or a drag that snaps to
// the end the pointer has crossed into. The window-level pointer pattern is the throttle's, which
// deliberately avoids pointer capture because some browsers refuse it, so a finger that drifts off
// the row keeps working and a pointercancel still ends the drag. It binds on both tiers, outside
// the touch block below: the first desktop switch shipped with this binding inside that block, and
// its legends did nothing under a mouse while the hidden select still worked. src/touch.js stays
// about flying: it does not learn what a skin or an airframe is.
function bindSwitch(id, trackId, legends, set) {
  const root = $(id), track = $(trackId);
  const nearest = (x) => {
    const r = screenStage.box(track);
    return x < r.left + r.width / 2 ? legends[0][1] : legends[1][1];
  };
  // A tap anywhere on the row outside the legends toggles, committed on release as a hardware toggle
  // is. The knob always sits at the current end, so the old press-resolves-to-nearest-end rule made a
  // tap on the knob, the natural target, do nothing. A drag past a 6 px dead zone still follows the
  // pointer and snaps to the end it crosses into; jitter under that cannot snap the knob back.
  let press = null;
  root.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
  root.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.switchLegend')) return;   // the legend's own click handles it
    event.preventDefault();
    press = { id: event.pointerId, x: screenStage.point(event).x, slid: false };
    root.classList.add('held');
  });
  window.addEventListener('pointermove', (event) => {
    if (!press || event.pointerId !== press.id) return;
    const { x } = screenStage.point(event);
    if (!press.slid && Math.abs(x - press.x) < 6) return;
    press.slid = true;
    root.classList.add('sliding');
    set(nearest(x));
  });
  const endPress = (event) => {
    if (!press || event.pointerId !== press.id) return;
    const tap = !press.slid && event.type === 'pointerup';
    press = null;
    root.classList.remove('held', 'sliding');
    // Only setSwitch writes the `on` class, so it reads the state; the setter's own guard handles
    // the rest (setAircraft refuses once a sortie is running).
    if (tap) set(legends[root.classList.contains('on') ? 0 : 1][1]);
  };
  window.addEventListener('pointerup', endPress);
  window.addEventListener('pointercancel', endPress);
  for (const [legendId, value] of legends) $(legendId).onclick = () => set(value);
  // The radiogroup pattern rather than a re-invention of it: focus follows the selection.
  root.addEventListener('keydown', (event) => {
    const back = ['ArrowLeft', 'ArrowUp', 'Home'], on = ['ArrowRight', 'ArrowDown', 'End'];
    if (!back.includes(event.key) && !on.includes(event.key)) return;
    event.preventDefault();
    const [legendId, value] = legends[back.includes(event.key) ? 0 : 1];
    set(value);
    $(legendId).focus();
  });
}
bindSwitch('skinSwitch', 'skinTrack', SKIN_LEGENDS, setSkin);
bindSwitch('aircraftSwitch', 'aircraftTrack', AIRFRAME_LEGENDS, setAircraft);
// A switch with one place to stand is not offered.
if (AIRFRAMES.length < 2) { $('aircraftSwitch').style.display = 'none'; CHANGE_AIRCRAFT.label = 'MAIN MENU'; }
if (!view.skins) $('skinSwitch').style.display = 'none';

$('start').onclick = launch;
if (touch) {
  const watchRelease = (cap, action) => {
    weaponCap.start(cap);
    if(input.paused || input.devCamera) return;
    // On a cap that offers a weapon in the air a hold follows it, and only a tap goes on to do what the press does.
    const flying = touch.offered[cap];
    if(flying && !flying.expired) return weaponCap.wait(flying, cap, () => { if(!input.paused && !input.devCamera) action(); });
    const previous=effects.lastMunition;
    action();
    if(effects.lastMunition!==previous) weaponCap.press(effects.lastMunition);
  };
  touch.on('mode', changeMode);
  touch.on('bomb', () => watchRelease('bomb', ()=>effects.dropBomb(flight, aircraft)));
  touch.on('seeker', () => watchRelease('seeker', ()=>flight.spec.rockets?engagement.launchRocket(flight):seekerPress(engagement, flight)));
  touch.on('releaseWeapon', ({ cap, tapped, held }) => weaponCap.lift(cap, tapped, held)?.());
  window.addEventListener('blur', () => weaponCap.release());
  touch.on('pause', () => { if (running) input.setPaused(true); });
  touch.on('resume', () => { input.setPaused(false); audio.start(); });
  // A sortie begun from a controller asks for no tilt, and needs none said to be missing.
  touch.on('notice', (text) => { if (!pad.used) engagement.message(text); });
  // Once the sortie is over only the end screen's buttons answer; true tells the layer the tap is spent.
  touch.on('tap', () => contextLost || !!hud.end || flight.crashed);
}
$('helpToggle').onclick = () => hud.toggleHelp();
// Hidden while the game is stopped (index.html), so it only ever pauses.
$('pauseButton').onclick = () => { input.setPaused(true); input.exitLock(); };
bindSound(audio, input, [$('sound'), $('soundTouch')]);
$('skinChoice').onchange = (event) => setSkin(event.target.value);

function resized() {
  screenStage.measure();
  const { width, height } = screenStage;
  // A collapsed or mid-rotation viewport can report zero: an aspect of Infinity or NaN would blank
  // every frame until the next good resize, and a 0 x 0 scene target is an incomplete framebuffer.
  if (!(width > 0 && height > 0)) return;
  // A canvas given the size it has is wiped all the same, and a page turned by the system leaves the picture its size.
  if (fitted !== pictureSize() || fittedRatio !== pixelRatio) fit();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  input.clampCursor();
}
window.addEventListener('resize', resized);
// A picture turned end for end is the same size, and nothing needs drawing again.
screenStage.onchange = () => { if (fitted !== pictureSize()) resized(); fitRow(); };

// ------------------------------------------------------------------------------- the frame

// One frame of everything the loop does. The animation loop and renderOnce both come through
// here, so a benchmark measures exactly what the game draws.
// With `rest`, a picture in which nothing has changed is left on the screen, and its clock stands still with it.
function frame(dt, stepSim, rest = false) {
  if (tour) { tourFrame(dt); return; }
  if (touch) touch.update(dt, flight);
  const aim = input.aim(chase.pilot), flown = pad.flying;
  // The controller flies in the place of the tilt and the keys; the tilt, taking over again, eases in from where it left off.
  const steer = flown ? (step) => pad.steer(step) : (step) => { touch.steer(step, flight); pad.ease(step); if (aim.active) aim.direction = input.worldAim; };
  if (stepSim) {
    instructor.mode = 'assist';
    sim.advance(dt, {
      flight, instructor, engagement, effects, aim,
      steer: flown || touch?.active ? steer : null,
      commands: () => input.devCamera ? {} : flown ? pad.commands() : touch?.active ? touch.commands(flight) : input.commands(flight),
      firing: () => !input.devCamera && !input.released && input.gunFiring(),
      after: () => { autoGear(flight); if (flown) pad.sighted(); },
    });
    audio.update(flight, false);
  } else if (touch?.active && !flown) steer(dt);
  elapsed += dt;

  // Everything below draws, from where things are at this moment between two steps.
  sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs, effects.targets);
  try { drawFrame(dt, stepSim, aim, rest); } finally { sim.restore(flight); }
}

function drawFrame(dt, stepSim, aim, rest) {
  if (stepSim) effects.draw(dt, flight, camera, (1 - sim.blend) * STEP);
  // A pause or a lost view holds the picture still. Before the first click nothing steps either, but V still answers.
  chase.waits = !!touch?.asking;
  chase.update(stepSim || !(input.paused || contextLost) ? dt : 0, flight, aim, running, false, input);
  // The weapon's view, and after a hit the target's, on the simulation's time. A crash gives the view back to the wreck.
  const heldCap = weaponCap.update(dt) && !input.paused;
  // One that stayed on the rack after all is not waited for.
  munitionCamera.update(camera, heldCap && !weaponCap.weapon.cancelled ? weaponCap.weapon : effects.lastMunition,
    input.keys.has('KeyU') || input.watchHeld || heldCap, stepSim ? dt : 0, input.devCamera || !!flight.crashed, input.paused || contextLost);
  // The view has come back with the key still down: the mouse flies the aircraft again.
  input.weaponViewOver = munitionCamera.over;
  if (input.devCamera) {
    input.devPosition ||= camera.position.clone();
    input.devLook ||= new THREE.Vector2();
    camera.rotation.set(input.devLook.y,input.devLook.x,0,'YXZ');
    const move = V3(Number(input.keys.has('KeyD'))-Number(input.keys.has('KeyA')),0,Number(input.keys.has('KeyS'))-Number(input.keys.has('KeyW')));
    if (move.lengthSq()) move.normalize().applyQuaternion(camera.quaternion);
    move.y += Number(input.keys.has('KeyE'))-Number(input.keys.has('KeyQ'));
    input.devPosition.addScaledVector(move,dt*(input.keys.has('ShiftLeft')?900:160));
    camera.position.copy(input.devPosition);
  } else input.devPosition = null;
  camera.updateMatrixWorld(true);
  input.projectAim(camera);
  audio.setGun(rumble.gun = stepSim && !input.devCamera && !input.released && input.gunFiring() && flight.rounds > 0 && !flight.crashed,flight,camera);
  view.place({ dt, elapsed, flight, camera });

  if (running) {
    const detachedView = !!munitionCamera.target || input.devCamera;
    hud.updateMarkers(flight, camera, input, effects, detachedView);
    hud.updateEngagement(flight, camera, input, engagement, detachedView, munitionCamera.target, munitionCamera.watched);
    hud.updateKillConfirmation(input.paused ? 0 : dt, effects, munitionCamera.target);
    if (touch?.active) touch.render(flight, effects, engagement, munitionCamera);
  }

  // Ten times a second; the part of a period left over counts towards the next.
  // A crash begins a period, so that it is seen and felt for a tenth of a second before its screen.
  hudTimer = flight.crashed && !wrecked ? 0 : hudTimer + dt;
  wrecked = flight.crashed;
  hudWritten = running && hudTimer >= 0.1;
  if (hudWritten) {
    hudTimer %= 0.1;
    hud.update(flight, camera, input, instructor, effects, hudOptions());
  }

  if (rest && !stepSim && view.still({ camera, flight })) { elapsed -= dt; return; }
  view.draw({ dt, elapsed, flight, camera, stepped: stepSim, lag: (1 - sim.blend) * STEP, hitFlash: effects.hitFlash });
}

// The HUD's options: in touch mode the layer supplies the hint wording, its voice and the crash
// copy. The class and the string travel together, so they can never disagree. A staged frame is a
// presentation still: the sim is stopped so the pose holds, but the HUD is written as if it were
// flying, or the loop would overwrite the staged hint with the paused one a tenth of a second later.
function hudOptions(paused = staged ? false : input.paused) {
  // The end screens take the cursor on the desktop; a finger needs nothing handed back.
  if (!touch?.active) return { paused, onEnd: () => input.release(), onEndClear: () => { input.stopScreen = false; } };
  const hint = touch.hint(flight, effects, paused, instructor, !!munitionCamera.target);
  return { paused, touch: true, hint: hint.text, hintVoice: hint.voice };
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!pace) { tick(now); return; }
  const dt = pace.next(now);
  if (dt) tick(now, dt);
}
// Coming back into view, a phone may have changed how often it refreshes its screen, and a picture left standing is drawn afresh.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { pace?.measure(); view.changed(); if (tour) touch?.syncWakeLock(false, true); } });

// One animation frame's work, apart from scheduling the next. Separate so tools/qa_black_frames.mjs
// can drive the real per-frame order with synthetic timestamps: headless Chrome throttles
// requestAnimationFrame to about once a second, too slow for the adaptive ratio ever to decide.
// `given` is the time the pace says this picture stands for; without it the clock does.
function tick(now, given = 0) {
  // A phone being turned may say so before its new size has settled, and not say it again. A page that is
  // pinched larger can read as a smaller window, which it is not.
  screenStage.measure();
  if (fitted !== pictureSize() && (window.visualViewport?.scale ?? 1) < 1.01) resized();
  if (refit && !contextLost) { refit = false; pixelRatio = sizes.size; fit(); }
  work?.begin();
  const raw = (now - lastFrame) / 1000;
  lastFrame = now;
  frameTimes.push(raw * 1000);
  if (frameTimes.length > 900) frameTimes.shift();
  const dt = given ? Math.min(given, 0.1) : Math.min(raw, 0.06);
  pad.frame(dt);
  // The simulation runs only while the pointer is locked to the canvas, which is what makes the
  // pause state and the lock state impossible to disagree, or while an end screen has the cursor.
  const stepSim = running && !input.paused && (input.locked || input.released) && !contextLost, moving = stepSim || !!tour;
  // Resize before drawing, never after. Resizing a WebGL canvas clears its drawing buffer, so the
  // old order (draw, then adapt the ratio) handed the compositor a cleared buffer for that frame:
  // one black frame every time the ratio stepped, which is what the random black flashes were.
  // The decision reads the previous frames' times, so the order changes nothing else.
  if (given && sizes) pace.budget(moving || input.devCamera, sizes, dt);
  if (moving && sizes && !pace) { if (!stressed && sizes.next(raw, view.arriving)) { pixelRatio = sizes.size; fit(); } }
  else if (moving && sizes) { if (given && !pace.boost && sizes.next(pace.missed > 0, dt)) { pixelRatio = sizes.size; fit(); } }
  else if (stepSim) adaptResolution(dt);
  try { frame(dt, stepSim, true); frameErrors = 0; }
  catch (error) {
    // Logged once, not sixty times a second; a run of failures says so on screen.
    if (frameErrors++ === 0) console.error(error);
    if (frameErrors === 120) { endTour(); hud.setStatus('RANGE STOPPED<small>Reload the page to fly again.</small>'); }
  }
  if (moving) work?.end();
  if (stepSim) card?.count(engagement.countdown());
  rumble.update(stepSim, hud.end === 'lost');
  // The game was replaced on the server while this page was open: said once a sortie, and the flight goes on.
  if (stepSim && !told && view.outdated) { told = true; engagement.message('NEW VERSION OUT · RELOAD THE PAGE'); }
  // The frame rate is a developer readout, not an instrument: shown with ?fps=1 or in the map camera.
  if (hudWritten && frameTimes.length > 8) {
    if (SHOW_FPS || input.devCamera) {
      const window90 = frameTimes.slice(-90);
      const mean = window90.reduce((a, b) => a + b, 0) / window90.length;
      hud.setFps(`${Math.round(1000 / mean)} FPS`);
    } else hud.setFps('');
  }
  canvas.classList.toggle('unlocked', !input.locked || input.clickWanted);
}

// ------------------------------------------------------------------------------- staging

// Poses unchanged from the first pass, with the seeding the rigid-body model needs so that legs,
// surfaces and the canard droop are real in the frame rather than left at their reset values.
const POSES = {
  ramp: [AIRPORT.spawn[0], null, AIRPORT.spawn[1], 0, 0],
  takeoff: [AIRPORT.spawn[0], 12, -950, 0.12, 92],
  cloud: [1600, 1000, -2600, 0.035, 200],
  bomb: [-980, 270, -3300, -0.12, 155],
  landing: [AIRPORT.spawn[0], 32, -100, 0.055, 84],
};

function stage(name) {
  if (!running) start();
  reset();
  input.setPaused(true);
  const pose = POSES[name] || POSES.ramp;
  const [x, y, z, pitch, speed] = pose;
  if (y !== null) flight.position.set(x, y, z);
  else flight.position.set(x, flight.position.y, z);
  // On the ramp the aircraft keeps the attitude it rests at, which is nose up on a tail wheel.
  if (name !== 'ramp') flight.attitude.setFromEuler(new THREE.Euler(pitch, 0, 0));
  flight.velocity.set(0, name === 'landing' ? -3 : name === 'takeoff' ? 9 : 0, -speed);
  flight.gear = ['ramp', 'takeoff', 'landing'].includes(name);
  flight.gearPosition = flight.gear ? 1 : 0;
  flight.airborneTime = name === 'ramp' ? 0 : 30;
  flight.landed = false;

  if (name === 'ramp') {
    // Thirty steps at 120 Hz with the brakes on: the oleos settle, the legs report real loads and
    // the canards sit at their parked droop.
    flight.setThrottle(0);
    for (let i = 0; i < 30; i++) flight.step(STEP, { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: true });
  } else {
    const full = ['cloud', 'takeoff'].includes(name), reheat = full && flight.spec.reheat;
    const lever = full ? flight.spec.throttleMax : 0.55;
    flight.setThrottle(lever);
    flight.spool = lever;
    flight.reheat = reheat ? 1 : 0;
    // The droop decays with a 0.4 s time constant, so one step would leave the canards parked.
    // Clearing it puts them where the airflow has them: deflected with the elevons.
    flight._droop = 0;
    flight.step(STEP, { pitch: name === 'takeoff' ? 0.35 : 0.05, roll: 0, yaw: 0, throttle: 0 });
    flight.spool = lever;
    flight.reheat = reheat ? 1 : 0;
    flight.surfaces.nozzle = reheat ? 1 : 0.1;
  }

  if (name === 'takeoff') {
    // Seed the spray the wheels threw up on the roll: at this pose the aircraft has just left the
    // wet runway, and the mist behind it is what the concept frame shows.
    for (let i = 0; i < 40; i++) {
      const back = 6 + i * 3.4;
      effects.spray.spawn({
        position: V3((Math.random() - 0.5) * 9, 0.6 + Math.random() * 2.2, -800 + back),
        velocity: V3(0, 0.6, 6), size: 3 + i * 0.25, alpha: 0.42 * Math.exp(-i / 22), life: 4,
      });
    }
    effects.spray.update(0.001, (p) => p.alpha > 0.01);
  }
  if (name === 'bomb') {
    // A missile already let go, with its motor lit, ahead of the aircraft.
    view.place({ dt: 0.016, elapsed, flight, camera });
    aircraft.root.updateMatrixWorld(true);
    effects.dropBomb(flight, aircraft);
    const bomb = effects.bombs[effects.bombs.length - 1];
    if (bomb) for (let i = 0; i < 40; i++) brimstoneStep(bomb, engagement.steer(bomb), 1 / 60);
  }

  view.place({ dt: 0.016, elapsed, flight, camera });
  effects.update(0.001, flight, camera, elapsed);
  chase.update(0.016, flight, null, true, true);
  view.place({ dt: 0.016, elapsed, flight, camera });
  hud.update(flight, camera, input, instructor, effects, { paused: true });
  // A staged frame is a presentation still, so clear the pause overlay that the interactive pause
  // would show. The normal pause text returns as soon as the viewer clicks to take the controls.
  hud.setStatus('');
  // One writer for the lever. frame() calls touch.steer(), which writes the layer's own throttle
  // back into the flight model, so without this the pose's throttle is overwritten by whatever the
  // last staged cell left on the slider and every ramp frame photographed a parked aircraft at full
  // reheat with the gate reading IDLE.
  if (touch?.active) { touch.throttle = flight.throttle; touch.renderThrottle(); }
  frame(0.001, false);
  return name;
}

// ------------------------------------------------------------------------------- metrics

function percentile(sorted, p) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

function metrics() {
  const samples = frameTimes.slice(-600);
  const sorted = samples.slice().sort((a, b) => a - b);
  const mean = samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : null;
  // The vsync interval is the median frame; a slow frame is one longer than one and a half of it.
  const recent = frameTimes.slice(-240);
  const median = percentile(recent.slice().sort((a, b) => a - b), 0.5);
  const slowFraction = recent.length && median
    ? recent.filter((t) => t > median * 1.5).length / recent.length : null;
  return {
    samples: samples.length,
    meanMs: samples.length > 4 ? mean : null,
    p95Ms: samples.length > 4 ? percentile(sorted, 0.95) : null,
    fps: samples.length > 4 && mean ? 1000 / mean : null,
    slowFraction,
    resolution: [canvas.width, canvas.height],
    pixelRatio: renderer.getPixelRatio(),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  };
}

// A synchronous frame, for measuring where requestAnimationFrame cannot be trusted: a tab that is
// not on show, or a browser driven by a tool, may freeze it.
function renderOnce(dt = 1 / 60) {
  frame(dt, running && !flight.crashed);
  return dt;
}

// WebGL queues its work, so the frame is finished on the GPU before the clock stops; without
// that the figure is the CPU's submission rate, which says nothing where the GPU is the limit.
function benchmark(frames = 240, dt = 1 / 60) {
  const warmup = Math.min(30, Math.floor(frames / 4));
  const gl = renderer.getContext();
  const times = [];
  for (let i = 0; i < frames + warmup; i++) {
    const t0 = performance.now();
    renderOnce(dt);
    gl.finish();
    const t1 = performance.now();
    if (i >= warmup) times.push(t1 - t0);
  }
  const sorted = times.slice().sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  return {
    frames: times.length,
    meanMs: mean,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted[sorted.length - 1],
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    pixelRatio: renderer.getPixelRatio(),
    resolution: [canvas.width, canvas.height],
  };
}

// Pixel ratio 2 with the post targets resized: four times the pixels, to see how much time is left over.
function stress(on = true) {
  stressed = !!on;
  pixelRatio = stressed ? 2 : sizes ? sizes.size : basePixelRatio();
  fit();
  return renderer.getPixelRatio();
}

// The touch overlay over a staged pose, for the layout screenshot. There is no device, so the
// neutral pose is injected first and a rolled sample after it, and the slider takes the pose's
// throttle from stage() rather than the other way about. The state goes second because
// tools/qa_touch.mjs calls touchDemo(STAGE, STATE).
function touchDemo(name = 'cloud', state = 'resting', beta = 50, gamma = 12) {
  if (!touch) { stage(name); return null; }
  // Entered before the pose is staged, so the layer is active while stage() paints its frame and
  // the lever is synced there: one writer for the throttle, and the ramp cell photographs the
  // resting quadrant the player actually meets.
  touch.enter();
  stage(name);
  // What an earlier test run stored must not blank the coaching lines in this one.
  touch.veteran = false;
  touch.simulate(beta, 0);
  touch.simulate(beta, gamma);
  // Set from scratch every time, because these two outlive reset() and would otherwise leak from
  // the previous cell of the matrix into this one.
  input.gunHeld = state === 'firing';
  touch.el.gun.classList.toggle('pressed', state === 'firing');
  if (state === 'warming' || state === 'searching') {
    // The seeker powered, cold-soaking and then looking: WARMING is the fringe without the bloom and
    // SEARCH is the full phosphor ramp.
    Object.assign(engagement.seeker, { enabled: true, warm: state === 'warming' ? 0.4 : 1, locked: false, target: null });
    engagement.remaining = 2;
  } else if (state === 'locked') {
    // Whether the launch is inhibited is the pose's business: the ramp cell is deliberately a
    // dimmed cap with a FIRE legend, which is what the shipped build already means.
    Object.assign(engagement.seeker, { enabled: true, warm: 1, locked: true, target: {} });
    engagement.remaining = 2;
  } else if (state === 'reloading') {
    // Every digit column exercised at once: the three countdowns read 7, 12 and 15.
    flight.rounds = 0;
    flight.bombs = 0;
    engagement.remaining = 0;
    engagement.reloadTime = 5;
    effects.reload = { rounds: 5, bombs: 13 };
  }
  // Held, not resumed: engagement.update() recomputes the seeker's target from the live air picture
  // every step, so a staged lock would be gone before the shutter.
  staged = true;
  hud.setStatus('');
  hud.update(flight, camera, input, instructor, effects, hudOptions(false));
  frame(0.001, false);
  return name;
}

function setAim(azimuth, elevation) {
  const direction = aimFromAngles(flight, azimuth, elevation);
  // Put the cursor where that direction lands on screen, so the reticle and the aim agree.
  const point = flight.position.clone().addScaledVector(direction, 1000).project(camera);
  input.worldAim = direction.clone();
  input.cursor.set(point.x * screenStage.width / 2, -point.y * screenStage.height / 2);
  input.clampCursor();
  return direction;
}

// The blur, blending and shadows of the panels are drawn with shaders of the browser's own, which it builds when it first needs them,
// and the picture waits behind that. They are drawn once here, too faint to see, so that ENTER finds them built.
// A weapon's cap changes its face as it is pressed and again with its weapon in the air, so it wears each of those here too.
const FACES = [['pressed'], ['watch', 'lit', 'pressed'], ['watch', 'lit'], ['watch', 'lit', 'reloading']];
async function rehearseScreens() {
  if (document.hidden) return;
  const shown = [$('hud'), $('buttons'), touch && $('touch')].filter((e) => e?.classList.contains('hidden')); if (!shown.length) return;
  for (const e of shown) { e.inert = true; e.style.opacity = '.004'; e.classList.remove('hidden'); }
  const wake = () => new Promise((done) => { const go = () => { clearTimeout(late); done(performance.now()); }, late = setTimeout(go, 500); requestAnimationFrame(go); });
  // Until a few frames in a row come at their usual pace again.
  const settle = async () => { for (let last = await wake(), even = 0, n = 0; even < 4 && n < 60 && !document.hidden; n++) { const now = await wake(); even = now - last < 40 ? even + 1 : 0; last = now; } };
  await settle();
  const caps = touch ? [touch.el.bomb, touch.el.seeker] : [], plain = caps.map((cap) => cap.className);
  for (const face of caps.length ? FACES : []) {
    caps.forEach((cap, i) => { cap.className = plain[i]; cap.classList.remove('dim', 'reloading'); cap.classList.add(...face); });
    await settle();
  }
  caps.forEach((cap, i) => { cap.className = plain[i]; });
  // And as the controls are once well away, where a page takes the glass from behind them then: legends on the view, then the
  // mode switch with its other word lit and under a thumb, and the lever in reheat with nothing on it.
  if (touch) {
    const mode = $('salvoMode'), lever = touch.el.track, was = [mode.className, lever.className];
    const drawn = async () => { $('touch').getAnimations?.({ subtree: true }).forEach((a) => a.transitionProperty && a.finish()); await settle(); };
    document.body.classList.add('aloft');
    await drawn();
    mode.classList.toggle('multiple'); lever.classList.add('reheat'); await drawn();
    mode.classList.add('pressed'); await drawn();
    mode.className = was[0]; lever.className = was[1];
    document.body.classList.remove('aloft');
  }
  for (const e of shown) { e.classList.add('hidden'); e.style.opacity = ''; e.inert = false; }
}

// ------------------------------------------------------------------------------- go

// The window may have been resized or turned while the island was built, before the listener existed.
window.dispatchEvent(new Event('resize'));
chase.update(1 / 60, flight, null, false, true);
// The view gets everything ready to draw before ENTER lights. bootTimes keeps each phase's milliseconds.
const bootTimes = await view.warm({ flight, camera, report: (fraction, text) => gauge(warm + (.99 - warm) * fraction, text) });
await rehearseScreens();
// The first frame draws here, behind the full gauge, so what is left of its cost (the shadow passes'
// own programs, the first buffer uploads) is paid before ENTER rather than after it.
gauge(.99, 'PREPARING · FIRST FRAME');
await new Promise((resolve) => setTimeout(resolve, 20));
{
  const t0 = performance.now();
  frame(0, false);
  bootTimes.firstFrame = Math.round(performance.now() - t0);
}
gauge(1);
await new Promise((resolve) => setTimeout(resolve, 20));
$('loading').classList.add('hidden');
$('start').disabled = false;
if (view.tour) $('menuTour').disabled = false;
// The loading cover fades to the live scene (index.html, #cover); once it has, it goes, so its
// decoder is not kept running under the flight.
document.body.classList.add('ready');
setTimeout(() => $('cover')?.remove(), 900);
started = true;
// Reaching this line means nothing that fired during loading was fatal, so clear any failure box.
$('error').classList.add('hidden');
lastFrame = performance.now(); // the first frame's time is that frame's, not the whole boot's
requestAnimationFrame(loop);

// Assigned last, once every await has settled, so a headless --eval that runs the moment the page
// loads either finds the whole object or none of it.
window.range = {
  flight, instructor, renderer, scene, camera, view, world: view.world, aircraft, effects, input, hud, engagement, touch, post: view.post, pace, sizes, audio, card, rumble,
  targets: effects.targets, bombs: effects.bombs,
  // The picture's turn and the sound, for whatever looks on from outside.
  picture: screenStage,
  start, reset, stage, metrics, renderOnce, benchmark, stress, setAim, touchDemo, setSkin, setAircraft, tick, bootTimes, returnToMenu,
  dropBomb: () => effects.dropBomb(flight, aircraft),
  fireGun: () => effects.fireGun(flight),
  explosion: (position, strength) => effects.explosion(position, strength),
  detonate: (store, position) => effects.detonate(store, position),
  setPaused: (value) => input.setPaused(value),
  startTour, endTour, get tour() { return tour; },
  resume: () => input.setPaused(false),
  // The level is built in as the page loads, so another one is another load.
  setLevel(tier) { const to = new URL(location.href); to.searchParams.set('tier', tier); input.allowLeave(); location.assign(to); },
  get contextLost() { return contextLost; },
  get paused() { return input.paused; },
  get followingMunition() { return munitionCamera.target; },
};
