// Procedural sound effects (Web Audio API): no audio files needed.
// Two profiles: a soft default set, and "hyper" mode for maximum dopamine.
import { SETTINGS, onSettingsChange } from './settings.js';

let ctx = null;
let master = null;
let noiseBuffer = null;

function ensureContext() {
    if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.ratio.value = 6;
        master = ctx.createGain();
        master.connect(compressor).connect(ctx.destination);
        applyVolume();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
}

function applyVolume() {
    if (!master) return;
    const level = SETTINGS.volume * (SETTINGS.hyperMode ? 1.0 : 0.6);
    master.gain.setTargetAtTime(level, ctx.currentTime, 0.02);
}
onSettingsChange(applyVolume);

const canPlay = () => SETTINGS.soundEnabled && SETTINGS.volume > 0 && ensureContext();

function tone({ freq, type = 'sine', at = 0, dur = 0.15, gain = 0.2, attack = 0.005, slideTo = null, detune = 0 }) {
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    osc.detune.value = detune;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
}

function noise({ at = 0, dur = 0.3, gain = 0.15, freq = 2000, q = 0.8, type = 'bandpass', sweepTo = null }) {
    if (!noiseBuffer) {
        noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    src.buffer = noiseBuffer;
    src.loop = true;
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    filter.Q.value = q;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(amp).connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
}

// Metallic coin "ting": two inharmonic partials
function coin(at, freq = 2400 + Math.random() * 1400, gain = 0.07) {
    tone({ freq, type: 'sine', at, dur: 0.35, gain });
    tone({ freq: freq * 2.76, type: 'sine', at, dur: 0.18, gain: gain * 0.5 });
}

function arpeggio(freqs, { step = 0.07, type = 'triangle', dur = 0.35, gain = 0.15, at = 0 } = {}) {
    freqs.forEach((freq, i) => tone({ freq, type, at: at + i * step, dur, gain }));
}

const NOTE = { C5: 523.25, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568, C7: 2093 };

// ---------- public API ----------

// Decelerating ticks while the reels spin. durations: seconds per reel
function spin(durations) {
    if (!canPlay()) return;
    const total = Math.max(...durations);
    const hyper = SETTINGS.hyperMode;
    let t = 0;
    let interval = hyper ? 0.028 : 0.045;
    while (t < total - 0.05) {
        if (hyper) {
            tone({ freq: 900 + Math.random() * 250, type: 'square', at: t, dur: 0.03, gain: 0.05 });
        } else {
            tone({ freq: 1500, type: 'sine', at: t, dur: 0.025, gain: 0.035 });
        }
        t += interval;
        interval *= hyper ? 1.07 : 1.11;
    }
}

// A single reel locking in
function land() {
    if (!canPlay()) return;
    if (SETTINGS.hyperMode) {
        tone({ freq: 140, type: 'sine', at: 0, dur: 0.18, gain: 0.35, slideTo: 60 });
        tone({ freq: 1320, type: 'square', at: 0, dur: 0.05, gain: 0.08 });
    } else {
        tone({ freq: 880, type: 'triangle', at: 0, dur: 0.12, gain: 0.1 });
        tone({ freq: 1320, type: 'sine', at: 0.01, dur: 0.1, gain: 0.04 });
    }
}

function softReveal(tier) {
    switch (tier) {
        case 'common':
            tone({ freq: 392, type: 'sine', dur: 0.18, gain: 0.06 });
            break;
        case 'rare':
            arpeggio([NOTE.E5, NOTE.A5], { type: 'sine', gain: 0.1 });
            break;
        case 'epic':
            arpeggio([NOTE.C5, NOTE.E5, NOTE.G5], { gain: 0.12 });
            break;
        case 'legendary':
            arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6], { gain: 0.13 });
            tone({ freq: NOTE.C7, type: 'sine', at: 0.3, dur: 0.8, gain: 0.04 });
            break;
        default: // iconic, mythic, heirloom, reward
            arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6], { gain: 0.13, step: 0.08 });
            [NOTE.C5, NOTE.E5, NOTE.G5].forEach(freq => tone({ freq, type: 'sine', at: 0.4, dur: 1.6, gain: 0.07, attack: 0.15 }));
            for (let i = 0; i < 6; i++) coin(0.45 + i * 0.09, undefined, 0.035);
    }
}

function hyperReveal(tier) {
    switch (tier) {
        case 'common':
            // sad little "womp"
            tone({ freq: 240, type: 'sawtooth', dur: 0.35, gain: 0.08, slideTo: 120 });
            break;
        case 'rare':
            noise({ dur: 0.08, gain: 0.2, freq: 5000, type: 'highpass' });
            coin(0.02, 2600, 0.12);
            coin(0.1, 3400, 0.12);
            break;
        case 'epic':
            noise({ dur: 0.1, gain: 0.25, freq: 5000, type: 'highpass' });
            arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6], { type: 'square', step: 0.05, gain: 0.09, dur: 0.2 });
            for (let i = 0; i < 6; i++) coin(0.15 + i * 0.05);
            break;
        case 'legendary':
            tone({ freq: 110, type: 'sine', dur: 0.6, gain: 0.45, slideTo: 40 });
            arpeggio([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7], { type: 'square', step: 0.045, gain: 0.08, dur: 0.18 });
            noise({ at: 0.05, dur: 0.6, gain: 0.15, freq: 400, sweepTo: 8000 });
            for (let i = 0; i < 14; i++) coin(0.3 + i * 0.04 + Math.random() * 0.03);
            break;
        default: { // iconic, mythic, heirloom, reward: JACKPOT
            // siren
            tone({ freq: 600, type: 'sawtooth', dur: 0.45, gain: 0.07, slideTo: 1400 });
            tone({ freq: 600, type: 'sawtooth', at: 0.45, dur: 0.45, gain: 0.07, slideTo: 1400 });
            // air horn: detuned saw stack
            [-12, 0, 9].forEach(detune => {
                tone({ freq: 466, type: 'sawtooth', at: 0.9, dur: 0.35, gain: 0.08, detune, attack: 0.01 });
                tone({ freq: 466, type: 'sawtooth', at: 1.3, dur: 0.7, gain: 0.08, detune, attack: 0.01, slideTo: 440 });
            });
            tone({ freq: 90, type: 'sine', at: 0.9, dur: 1.2, gain: 0.5, slideTo: 35 });
            noise({ at: 0.85, dur: 1.0, gain: 0.2, freq: 300, sweepTo: 9000 });
            for (let i = 0; i < 36; i++) coin(0.9 + i * 0.035 + Math.random() * 0.04, undefined, 0.06);
            arpeggio([NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7], { type: 'square', at: 2.0, step: 0.06, gain: 0.07 });
        }
    }
}

function reveal(tier) {
    if (!canPlay()) return;
    (SETTINGS.hyperMode ? hyperReveal : softReveal)(tier);
}

function click() {
    if (!canPlay()) return;
    tone({ freq: SETTINGS.hyperMode ? 1800 : 1200, type: 'sine', dur: 0.04, gain: 0.04 });
}

// Short preview so people can hear the profile they picked
function preview() {
    if (!canPlay()) return;
    reveal(SETTINGS.hyperMode ? 'legendary' : 'epic');
}

export const SFX = { spin, land, reveal, click, preview, unlock: ensureContext };
