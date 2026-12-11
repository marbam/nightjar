window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    // Small Web Audio effects. Nothing plays until the first click (browsers require it).
    let ctx = null;
    function audio() {
        if (!ctx) {
            try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
        }
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
    }

    function tone(freq, start, len, type, vol) {
        const a = audio();
        if (!a) return;
        const o = a.createOscillator(), gn = a.createGain();
        o.type = type || 'sine';
        o.frequency.value = freq;
        const t = a.currentTime + start;
        gn.gain.setValueAtTime(0, t);
        gn.gain.linearRampToValueAtTime(vol || 0.08, t + 0.01);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(gn).connect(a.destination);
        o.start(t);
        o.stop(t + len + 0.05);
    }

    const SOUNDS = {
        click: () => tone(1400, 0, 0.04, 'square', 0.03),
        dispatch: () => { tone(520, 0, 0.09, 'square', 0.04); tone(780, 0.08, 0.12, 'square', 0.04); },
        win: () => { tone(660, 0, 0.15, 'triangle'); tone(880, 0.12, 0.2, 'triangle'); },
        fail: () => { tone(300, 0, 0.2, 'sawtooth', 0.05); tone(200, 0.15, 0.3, 'sawtooth', 0.05); },
        level: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.18, 'triangle', 0.07)); },
        freed: () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.3, 'triangle', 0.07)); },
        bad: () => tone(140, 0, 0.6, 'sawtooth', 0.06),
    };

    NJ.sound = {
        play(name) {
            if (!NJ.game.s || !NJ.game.s.settings.sound) return;
            const f = SOUNDS[name];
            if (f) f();
        },
        unlock: audio,
    };
})(window.NJ);
