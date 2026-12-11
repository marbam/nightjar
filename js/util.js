window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    const params = new URLSearchParams(location.search);

    // Seeded random numbers (mulberry32). ?seed=123 in the URL gives a repeatable game.
    NJ.makeRng = function (seed) {
        let a = seed >>> 0;
        const next = function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        next.range = (lo, hi) => lo + next() * (hi - lo);
        next.int = (lo, hi) => Math.floor(lo + next() * (hi - lo + 1));
        next.pick = (arr) => arr[Math.floor(next() * arr.length)];
        next.chance = (p) => next() < p;
        next.gauss = () => (next() + next() + next() + next() - 2) * 1.732;
        return next;
    };
    NJ.seeded = params.has('seed');
    NJ.rng = NJ.makeRng(NJ.seeded ? Number(params.get('seed')) : (Date.now() ^ (Math.random() * 1e9)));

    // localStorage that can never break the game (private windows, blocked storage).
    NJ.store = {
        get(key) {
            try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
        },
        set(key, value) {
            try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
        },
        remove(key) {
            try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
        },
    };

    // ---- Map projection: Miller cylindrical. my() is in radians-ish units, like longitude in radians. ----
    const RAD = Math.PI / 180;
    NJ.my = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD));
    // The part of the world the map must always show; it's fitted into the canvas and centred.
    NJ.VIEW = { w: -126, e: 160, n: 70, s: -47 };

    // ---- Formatting ----
    NJ.money = function (v) {
        v = Math.round(v);
        if (Math.abs(v) >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-GB');
    };
    NJ.int = (v) => Math.round(v).toLocaleString('en-GB');
    // Seconds as m:ss, or h:mm:ss.
    NJ.clock = function (sec) {
        sec = Math.max(0, Math.ceil(sec));
        const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        const ss = String(s).padStart(2, '0');
        return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
    };
    // Rough duration in words, for long spans.
    NJ.span = function (sec) {
        if (sec < 90) return Math.round(sec) + ' sec';
        if (sec < 5400) return Math.round(sec / 60) + ' min';
        return (sec / 3600).toFixed(1) + ' hours';
    };
    NJ.esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    NJ.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    NJ.initials = (name) => name.split(' ').map((p) => p[0]).join('').slice(0, 2);
})(window.NJ);
