// RANGE audio: one engine tone plus filtered noise, a gun report and a burst for impacts. Built
// with the Web Audio API, so nothing is fetched and nothing is encoded into the bundle.
const LAUNCH = .85;   // seconds of the burst a motor lights with

export class Audio {
  constructor() {
    this.context = null;
    this.opened = null;
    this.muted = false;
  }

  // Making a context waits for the browser to start its sound service, up to half a second in which the page can do nothing. That
  // wait belongs to loading and not to the first moment of a flight. What is made here is silent until a gesture resumes it.
  open() {
    if (this.context || this.opened) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) try { this.opened = new Context(); this.launchNoise = this.launchBurst(this.opened); } catch { /* asked for again at the gesture */ }
  }

  // The noise of a motor lighting. It is worked out sample by sample, long enough to make the frame of a launch late, so it is made
  // once with the sound and every launch plays it.
  launchBurst(context) {
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * LAUNCH), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / context.sampleRate;
      data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 4) + Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t * 20) * .45;
    }
    return buffer;
  }

  // Called from a user gesture, which is what browsers require before audio may start. iOS also
  // mutes Web Audio under the ringer switch unless the page claims a playback session, so that is
  // asked for here (Safari 17), and the context is resumed explicitly: Safari can hand one over
  // suspended even inside the gesture.
  start() {
    if (this.context) { this.context.resume(); return; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not offered */ }
    this.open();
    const context = this.opened;
    if (!context) return;
    this.context = context;
    context.resume();
    this.master = context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(context.destination);

    this.engine = context.createOscillator();
    this.engine.type = 'sawtooth';
    this.engineGain = context.createGain();
    this.engineGain.gain.value = 0;   // silent until it is said what is to be heard
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 650;
    this.engine.connect(filter).connect(this.engineGain).connect(this.master);
    this.engine.start();

    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + Math.random() * 0.12 - 0.06) / 1.03;
      data[i] = last * 3;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    this.noiseGain = context.createGain();
    this.noiseGain.gain.value = 0;
    source.connect(this.noiseGain).connect(this.master);
    source.start();
    this.seekerTone=context.createOscillator();this.seekerTone.type='sine';
    this.seekerGain=context.createGain();this.seekerGain.gain.value=0;
    this.seekerTone.connect(this.seekerGain).connect(this.master);this.seekerTone.start();

    this.cannonLoops = new Map();
    this.cannon = context.createBufferSource();this.cannon.buffer=this.cannonLoop(.065);this.cannon.loop=true;
    this.cannonGain=context.createGain();this.cannonGain.gain.value=0;
    this.cannonPanner=context.createPanner();this.cannonPanner.panningModel='HRTF';
    this.cannonPanner.refDistance=30;this.cannonPanner.rolloffFactor=.6;
    this.cannon.connect(this.cannonGain).connect(this.cannonPanner).connect(this.master);this.cannon.start();
  }

  // One continuous cannon loop of sixteen reports at a gun's own rate of fire, built once for each
  // rate. Every report sounds the same at any rate; only the gap between them differs. Gating the
  // loop's gain avoids overlapping reports.
  cannonLoop(seconds) {
    let loop = this.cannonLoops.get(seconds);
    if (loop) return loop;
    const rate = this.context.sampleRate, period = Math.round(rate*seconds);
    loop = this.context.createBuffer(1, period*16, rate);
    const samples = loop.getChannelData(0);
    for (let i=0;i<samples.length;i++) {
      const t=(i%period)/rate;
      samples[i]=(Math.random()*2-1)*Math.exp(-t*85)*.65 + Math.sin(t*2*Math.PI*92)*Math.exp(-t*48)*.55;
    }
    this.cannonLoops.set(seconds, loop);
    return loop;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.context.currentTime, 0.05);
    return this.muted;
  }

  // Sends a value on its way, unless it is already going there: the curve is the same, and each new one is work for the sound's own
  // thread. `least` is a difference nobody hears.
  toward(param,value,now,time,least=0){
    const to=(this.targets||=new Map()).get(param);if(to!==undefined&&Math.abs(to-value)<=least)return;
    this.targets.set(param,value);param.setTargetAtTime(value,now,time);
  }

  seeker(enabled,locked,acquiring){
    if(!this.context)return;const t=this.context.currentTime;
    this.toward(this.seekerTone.frequency,locked?870:acquiring?620:380,t,.06);
    this.toward(this.seekerGain.gain,enabled?(locked?.019:(Math.sin(t*14)>0?.007:0)):0,t,.03);
  }

  update(flight, paused) {
    if (!this.context) return;
    const now = this.context.currentTime;
    if (paused || flight.crashed) this.setGun(false);
    const speed = flight.velocity.length();
    this.toward(this.engine.frequency, 28 + flight.spool * 68 + speed * 0.06, now, 0.2, 0.03);
    this.toward(this.engineGain.gain, paused || flight.crashed ? 0 : 0.012 + flight.spool * 0.045, now, 0.15, 0.00005);
    this.toward(this.noiseGain.gain, paused || flight.crashed ? 0 : 0.04 + flight.spool * 0.18 + speed * 0.0003, now, 0.2, 0.0002);
  }

  // The aircraft stands and nothing of it has moved yet: a faint tone and a little air.
  stand() {
    if (!this.context) return;
    const now = this.context.currentTime;
    this.toward(this.engine.frequency, 440, now, 0.2);
    this.toward(this.engineGain.gain, 0.005, now, 0.15);
    this.toward(this.noiseGain.gain, 0.03, now, 0.2);
  }

  // The air alone, at so many metres a second: an eye that goes about with no aircraft round it.
  glide(speed) {
    if (!this.context) return;
    const now = this.context.currentTime;
    this.setGun(false);
    this.toward(this.engineGain.gain, 0, now, 0.15);
    this.toward(this.noiseGain.gain, 0.058 + speed * 0.0003, now, 0.2, 0.0002);
  }

  gun() {
    if (!this.context) return;
    const now = this.context.currentTime;
    const o = this.context.createOscillator();
    const g = this.context.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(72, now);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(now + 0.07);
  }

  setGun(firing, flight, camera) {
    if (!this.context) return;
    const now=this.context.currentTime;
    // Only the gun has a place in the world, so nobody hears where anything is while it is silent. It is put there before it starts.
    if (firing) this.gunHeard=now+.1;
    if (flight && camera && now<(this.gunHeard??0)) this.place(flight,camera);
    if (firing !== this.gunActive) {
      if (firing) {
        this.cannon.stop();this.cannon.disconnect();
        this.cannon=this.context.createBufferSource();this.cannon.loop=true;
        this.cannon.buffer=this.cannonLoop(flight?.spec.gun.period||.065);
        this.cannon.connect(this.cannonGain);this.cannon.start(now);
      }
      this.cannonGain.gain.setTargetAtTime(firing ? .48 : 0,now,.006);
      this.gunActive=firing;
    }
  }

  place(flight, camera) {
    const position=flight.position.clone().addScaledVector(flight.basis().forward,8);
    this.cannonPanner.setPosition(position.x,position.y,position.z);
    const forward=camera.getWorldDirection(position), up=camera.up;
    const listener=this.context.listener;
    listener.setPosition(camera.position.x,camera.position.y,camera.position.z);
    listener.setOrientation(forward.x,forward.y,forward.z,up.x,up.y,up.z);
  }

  burst() {
    if (!this.context) return;
    const now = this.context.currentTime;
    const o = this.context.createOscillator();
    const g = this.context.createGain();
    o.frequency.setValueAtTime(85, now);
    o.frequency.exponentialRampToValueAtTime(24, now + 0.8);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(now + 1);
  }

  // `loud` is less than one for those that follow the first of a salvo, which together would clip.
  missileLaunch(loud=1) {
    if(!this.context)return;
    const context=this.context,now=context.currentTime,duration=LAUNCH;
    const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=this.launchNoise;filter.type='lowpass';filter.frequency.setValueAtTime(2800,now);
    filter.frequency.exponentialRampToValueAtTime(450,now+duration);
    gain.gain.setValueAtTime(.6*loud,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
    source.connect(filter).connect(gain).connect(this.master);source.start(now);
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
  }

  // A short metallic confirmation, mixed through the same mute control as the aircraft.
  confirmKill() {
    if (!this.context) return;
    const context = this.context, now = context.currentTime;
    // Limit simultaneous blast kills to one chime, without losing their separate text events.
    if (now - (this.lastKillSound ?? -1) < .12) return;
    this.lastKillSound = now;
    for (const [frequency, level, length] of [[1850,.26,.16],[2960,.12,.10],[4210,.06,.065]]) {
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.frequency.setValueAtTime(frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * .87, now + length);
      gain.gain.setValueAtTime(.001, now);
      gain.gain.linearRampToValueAtTime(level, now + .002);
      gain.gain.exponentialRampToValueAtTime(.001, now + length);
      oscillator.connect(gain).connect(this.master);
      oscillator.start(now); oscillator.stop(now + length + .01);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
  }

  // A soft thump for a touchdown, scaled by the sink rate.
  touchdown(strength) {
    if (!this.context) return;
    const now = this.context.currentTime;
    const o = this.context.createOscillator();
    const g = this.context.createGain();
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.35);
    g.gain.setValueAtTime(Math.min(0.25, 0.05 + strength * 0.05), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(now + 0.5);
  }
}
