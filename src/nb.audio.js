/* ============================================================
   nb.audio.js — procedural Web Audio sound engine
   ============================================================ */
(function (NB) {
  'use strict';
  let actx = null, master = null, droneNodes = null, enabled = true;

  function init() {
    if (actx) return;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain(); master.gain.value = (NB.Settings && NB.Settings.values.volume != null) ? NB.Settings.values.volume : 0.45; master.connect(actx.destination);
    } catch (e) { enabled = false; }
  }
  function resume() { if (actx && actx.state === 'suspended') actx.resume(); }
  function tone(freq, dur, type, vol, slideTo) {
    if (!actx) return;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    if (slideTo) { const t = actx.currentTime + dur; o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t); }
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(vol, actx.currentTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.connect(g); g.connect(master); o.start(); o.stop(actx.currentTime + dur + 0.02);
  }
  function noise(dur, vol, filt, type) {
    if (!actx) return;
    const len = Math.floor(actx.sampleRate * dur);
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = actx.createBufferSource(); src.buffer = buf;
    const f = actx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = filt || 1000;
    const g = actx.createGain(); g.gain.value = vol || 0.3;
    src.connect(f); f.connect(g); g.connect(master); src.start();
  }
  const SFX = {
    shoot(w) {
      if (w === 'pistol') { tone(880, 0.12, 'square', 0.22, 220); noise(0.08, 0.14, 2200); }
      else if (w === 'shotgun') { noise(0.26, 0.4, 700); tone(140, 0.26, 'sawtooth', 0.3, 55); }
      else { tone(1100, 0.06, 'square', 0.14, 520); noise(0.04, 0.1, 3200); }
    },
    enemyShoot() { tone(520, 0.1, 'sawtooth', 0.08, 170); },
    hit() { tone(320, 0.09, 'sawtooth', 0.18, 120); noise(0.05, 0.1, 1500); },
    kill() { noise(0.42, 0.34, 600); tone(180, 0.42, 'sawtooth', 0.24, 38); },
    hurt() { noise(0.2, 0.3, 500); tone(120, 0.2, 'square', 0.18, 48); },
    pickup() { tone(660, 0.08, 'sine', 0.22); setTimeout(() => tone(990, 0.12, 'sine', 0.22), 70); },
    empty() { tone(200, 0.05, 'square', 0.08); },
    reload() { tone(300, 0.05, 'square', 0.1); setTimeout(() => tone(450, 0.05, 'square', 0.1), 120); },
    levelClear() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.28), i * 110)); },
    gameOver() { [400, 300, 200, 120].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'sawtooth', 0.28, f * 0.5), i * 190)); },
    jump() { tone(420, 0.12, 'sine', 0.14, 700); },
    step() { tone(90, 0.05, 'sine', 0.05); },
  };
  function drone(on) {
    if (!actx) return;
    if (on && !droneNodes) {
      const o1 = actx.createOscillator(), o2 = actx.createOscillator(), g = actx.createGain();
      o1.type = 'sine'; o1.frequency.value = 55;
      o2.type = 'sine'; o2.frequency.value = 82.5;
      g.gain.value = 0.05;
      const lfo = actx.createOscillator(), lg = actx.createGain();
      lfo.frequency.value = 0.18; lg.gain.value = 0.025; lfo.connect(lg); lg.connect(g.gain);
      o1.connect(g); o2.connect(g); g.connect(master);
      o1.start(); o2.start(); lfo.start();
      droneNodes = { o1, o2, lfo };
    } else if (!on && droneNodes) {
      try { droneNodes.o1.stop(); droneNodes.o2.stop(); droneNodes.lfo.stop(); } catch (e) {}
      droneNodes = null;
    }
  }

  NB.Audio = { init, resume, drone, sfx: SFX, setVolume(v) { if (master) master.gain.value = v; }, get ok() { return !!actx && enabled; } };
})(window.NB = window.NB || {});
