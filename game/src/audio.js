// audio.js — tiny synthesized sound: engine hum, beeps, finish fanfare.
// WebAudio only, no audio files, no network. Everything is guarded so the
// game plays fine where audio is unavailable (headless screenshots).

(function () {
  'use strict';

  var ctx = null;
  var engineOsc = null;
  var engineGain = null;
  var muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    var ac = ensure();
    if (ac && ac.state === 'suspended') {
      ac.resume().catch(function () {});
    }
  }

  function setMuted(m) {
    muted = m;
    if (engineGain) engineGain.gain.value = muted ? 0 : 0.05;
  }

  function isMuted() { return muted; }

  // Continuous engine tone whose pitch follows speed.
  function engine(speedFrac) {
    if (muted) return;
    var ac = ensure();
    if (!ac) return;
    try {
      if (!engineOsc) {
        engineOsc = ac.createOscillator();
        engineOsc.type = 'sawtooth';
        engineGain = ac.createGain();
        engineGain.gain.value = 0.05;
        var filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        engineOsc.connect(filter);
        filter.connect(engineGain);
        engineGain.connect(ac.destination);
        engineOsc.start();
      }
      engineOsc.frequency.setTargetAtTime(70 + speedFrac * 260, ac.currentTime, 0.08);
    } catch (e) { /* audio is best-effort */ }
  }

  function engineOff() {
    if (engineOsc) {
      try { engineOsc.stop(); } catch (e) {}
      engineOsc = null;
      engineGain = null;
    }
  }

  function beep(freq, durMs, vol) {
    if (muted) return;
    var ac = ensure();
    if (!ac) return;
    try {
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = vol || 0.12;
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + durMs / 1000);
    } catch (e) { /* audio is best-effort */ }
  }

  function fanfare() {
    if (muted) return;
    var notes = [523, 659, 784, 1047];
    for (var i = 0; i < notes.length; i++) {
      (function (freq, delay) {
        setTimeout(function () { beep(freq, 220, 0.14); }, delay);
      })(notes[i], i * 160);
    }
  }

  window.SunsetAudio = {
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    engine: engine,
    engineOff: engineOff,
    beep: beep,
    fanfare: fanfare
  };
})();
