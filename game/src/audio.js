// Wattle Dash — synthesized sound. No audio files: every gobble, chime and
// thud is built from oscillators and noise in the WebAudio API, so the game
// stays fully offline in a single folder.
'use strict';

const Sound = (() => {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  function tone(freqA, freqB, seconds, type, volume, when = 0) {
    const ac = ensure();
    if (!ac || muted) return;
    const t0 = ac.currentTime + when;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noise(seconds, volume, filterFreq, when = 0) {
    const ac = ensure();
    if (!ac || muted) return;
    const t0 = ac.currentTime + when;
    const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ac.createGain();
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(t0);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    jump() { tone(280, 620, 0.16, 'square', 0.05); },
    slide() { noise(0.22, 0.10, 900); },
    lane() { noise(0.07, 0.05, 2400); },
    corn() { tone(880, 1320, 0.09, 'sine', 0.09); tone(1320, 1760, 0.1, 'sine', 0.06, 0.05); },
    golden() { [660, 880, 1100, 1470].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.09, i * 0.06)); },
    nearMiss() { noise(0.16, 0.07, 3200); },
    thud() { tone(150, 45, 0.25, 'sine', 0.22); noise(0.18, 0.16, 500); },
    gobble() {
      // A turkey gobble: a fast burst of descending blips.
      for (let i = 0; i < 6; i++) tone(420 - i * 28, 190, 0.07, 'sawtooth', 0.055, i * 0.055);
    },
    farmerShout() { tone(196, 130, 0.3, 'sawtooth', 0.07); tone(147, 98, 0.34, 'sawtooth', 0.06, 0.1); },
    caught() {
      tone(392, 392, 0.16, 'triangle', 0.12);
      tone(330, 330, 0.16, 'triangle', 0.12, 0.18);
      tone(262, 196, 0.42, 'triangle', 0.13, 0.36);
      for (let i = 0; i < 6; i++) tone(420 - i * 28, 190, 0.07, 'sawtooth', 0.05, 0.5 + i * 0.055);
    },
    escaped() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.1, i * 0.11)); },
    click() { tone(700, 500, 0.06, 'square', 0.05); },
  };
})();
