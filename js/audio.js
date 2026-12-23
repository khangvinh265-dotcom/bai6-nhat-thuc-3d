/* ==========================================================================
   COSMIC AMBIENT MUSIC ENGINE (Pure Web Audio API — Zero External Audio Files)
   Synthesizes lush space pads, soft celestial chimes, warm sub-bass, & reverb.
   ========================================================================== */
(function (global) {
  'use strict';

  class CosmicAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.padBus = null;
      this.arpBus = null;
      this.reverbNode = null;
      this.isPlaying = false;
      this.volume = 0.55;
      this.mood = 'cosmos'; // 'cosmos' | 'eclipse'
      this.chordTimer = null;
      this.arpTimer = null;
      this.chordIndex = 0;
      this.activeNodes = [];

      // Lush celestial chord progressions (Hz)
      this.progressions = {
        cosmos: [
          [146.83, 220.00, 261.63, 329.63, 440.00], // Dm9
          [116.54, 174.61, 220.00, 293.66, 349.23], // Bbmaj7
          [174.61, 261.63, 329.63, 392.00, 523.25], // Fmaj9
          [130.81, 196.00, 293.66, 329.63, 392.00]  // Cadd9
        ],
        eclipse: [
          [110.00, 164.81, 196.00, 246.94, 329.63], // Am9
          [130.81, 196.00, 246.94, 293.66, 392.00], // Cmaj9
          [98.00,  146.83, 196.00, 246.94, 329.63], // G6
          [87.31,  130.81, 164.81, 220.00, 261.63]  // Fmaj7
        ]
      };

      this.pentatonicBell = {
        cosmos: [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66],
        eclipse: [440.00, 493.88, 523.25, 659.25, 783.99, 987.77, 1318.51]
      };
    }

    initContext() {
      if (this.ctx) return;
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      // Master Gain with gentle limiter compressor
      var comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 3;
      comp.attack.value = 0.05;
      comp.release.value = 0.3;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);

      // Algorithmic stereo shimmer reverb impulse response
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(4.2, 2.4);

      var wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.62;

      var dryGain = this.ctx.createGain();
      dryGain.gain.value = 0.55;

      // Lowpass filter for warm velvet space pad tone
      this.padFilter = this.ctx.createBiquadFilter();
      this.padFilter.type = 'lowpass';
      this.padFilter.frequency.value = 920;
      this.padFilter.Q.value = 0.7;

      // Subtle slow LFO modulating pad filter cutoff
      var lfo = this.ctx.createOscillator();
      var lfoGain = this.ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.085;
      lfoGain.gain.value = 360;
      lfo.connect(lfoGain);
      lfoGain.connect(this.padFilter.frequency);
      lfo.start();

      this.padBus = this.ctx.createGain();
      this.padBus.gain.value = 0.55;

      this.arpBus = this.ctx.createGain();
      this.arpBus.gain.value = 0.34;

      // Routing: padBus -> padFilter -> (dry + reverb) -> master -> comp -> dest
      this.padBus.connect(this.padFilter);
      this.padFilter.connect(dryGain);
      this.padFilter.connect(this.reverbNode);

      // Routing: arpBus -> (dry + reverb)
      this.arpBus.connect(dryGain);
      this.arpBus.connect(this.reverbNode);

      this.reverbNode.connect(wetGain);
      dryGain.connect(this.masterGain);
      wetGain.connect(this.masterGain);

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
    }

    createReverbImpulse(duration, decay) {
      var rate = this.ctx.sampleRate;
      var length = Math.floor(rate * duration);
      var buffer = this.ctx.createBuffer(2, length, rate);
      for (var ch = 0; ch < 2; ch++) {
        var data = buffer.getChannelData(ch);
        for (var i = 0; i < length; i++) {
          var t = i / length;
          // Smooth fade-in then exponential tail
          var env = Math.min(1, i / (rate * 0.04)) * Math.pow(1 - t, decay);
          data[i] = (Math.random() * 2 - 1) * env;
        }
      }
      return buffer;
    }

    playChordPad() {
      if (!this.isPlaying || !this.ctx) return;

      var prog = this.progressions[this.mood] || this.progressions.cosmos;
      var chord = prog[this.chordIndex % prog.length];
      this.chordIndex++;

      var now = this.ctx.currentTime;
      var dur = 8.4; // Overlapping lush 8.4s clouds every 6.8s

      // Deep warm sub-drone on root octave below
      this.spawnVoice(chord[0] * 0.5, 'sine', 0.24, now, dur, 0);

      // Rich detuned stereo pad voices
      for (var i = 0; i < chord.length; i++) {
        var freq = chord[i];
        var gainAmt = i === 0 ? 0.14 : 0.095;
        this.spawnVoice(freq, 'triangle', gainAmt, now, dur, -4.5);
        this.spawnVoice(freq, 'sine', gainAmt * 0.85, now, dur, +4.5);
      }
    }

    spawnVoice(freq, type, peakGain, startTime, duration, detuneCents) {
      var osc = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(detuneCents, startTime);

      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(peakGain, startTime + 1.15);
      g.gain.setValueAtTime(peakGain * 0.9, startTime + duration - 2.6);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(g);
      g.connect(this.padBus);
      osc.onended = function () { g.disconnect(); };
      osc.start(startTime);
      osc.stop(startTime + duration + 0.1);
    }

    playStarlightNote() {
      if (!this.isPlaying || !this.ctx) return;
      // Sparse, delicate shimmering starlight chime
      if (Math.random() < 0.22) return;

      var scale = this.pentatonicBell[this.mood] || this.pentatonicBell.cosmos;
      var freq = scale[Math.floor(Math.random() * scale.length)];
      var now = this.ctx.currentTime;

      var osc = this.ctx.createOscillator();
      var oscHarm = this.ctx.createOscillator();
      var g = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      oscHarm.type = 'triangle';
      oscHarm.frequency.setValueAtTime(freq * 2, now);

      var hGain = this.ctx.createGain();
      hGain.gain.value = 0.16;

      var peak = 0.075 + Math.random() * 0.045;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

      osc.connect(g);
      oscHarm.connect(hGain);
      hGain.connect(g);
      g.connect(this.arpBus);

      osc.start(now);
      oscHarm.start(now);
      osc.stop(now + 3.5);
      oscHarm.stop(now + 3.5);
    }

    playSlideChime() {
      // Very subtle airy swoosh/bell only when music is active
      if (!this.isPlaying || !this.ctx) return;
      var now = this.ctx.currentTime;
      var osc = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.mood === 'eclipse' ? 659.25 : 783.99, now);
      osc.frequency.exponentialRampToValueAtTime(this.mood === 'eclipse' ? 987.77 : 1046.5, now + 0.25);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.045, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

      osc.connect(g);
      g.connect(this.arpBus);
      osc.start(now);
      osc.stop(now + 0.9);
    }

    playQuizSfx(type) {
      // Crisp, pleasant Web Audio quiz sound effects (correct / wrong / victory)
      this.initContext();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();

      var now = this.ctx.currentTime;
      var notes = type === 'correct'
        ? [523.25, 659.25, 783.99]
        : type === 'victory'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [280.0, 215.0];

      for (var i = 0; i < notes.length; i++) {
        var osc = this.ctx.createOscillator();
        var g = this.ctx.createGain();
        var t0 = now + i * (type === 'wrong' ? 0.11 : 0.085);
        osc.type = type === 'wrong' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(notes[i], t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(type === 'wrong' ? 0.11 : 0.13, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + (type === 'victory' ? 0.65 : 0.34));
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.onended = (function (gainNode) { return function () { gainNode.disconnect(); }; })(g);
        osc.start(t0);
        osc.stop(t0 + (type === 'victory' ? 0.7 : 0.38));
      }
    }

    start() {
      this.initContext();
      if (!this.ctx) return false;

      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      if (this.isPlaying) return true;

      this.isPlaying = true;
      var now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(this.volume * 0.85, now + 1.4);

      this.playChordPad();
      var self = this;
      this.chordTimer = setInterval(function () { self.playChordPad(); }, 6800);
      this.arpTimer = setInterval(function () { self.playStarlightNote(); }, 2100);
      setTimeout(function () { self.playStarlightNote(); }, 950);
      return true;
    }

    stop() {
      if (!this.isPlaying) return false;
      this.isPlaying = false;
      clearInterval(this.chordTimer);
      clearInterval(this.arpTimer);
      this.chordTimer = null;
      this.arpTimer = null;

      if (this.ctx && this.masterGain) {
        var now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      }
      return false;
    }

    toggle() {
      return this.isPlaying ? this.stop() : this.start();
    }

    setVolume(pct) {
      this.volume = Math.max(0, Math.min(1, pct / 100));
      if (this.isPlaying && this.ctx && this.masterGain) {
        var now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.linearRampToValueAtTime(Math.max(0.0001, this.volume * 0.85), now + 0.15);
      }
    }

    setMood(mood) {
      if (this.mood === mood) return;
      this.mood = mood;
      if (this.isPlaying) {
        this.playChordPad();
      }
    }
  }

  global.CosmicAudio = new CosmicAudioEngine();
})(window);
