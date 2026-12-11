window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    // Draws the world map. Sea, land and graticule are cached on a background canvas, rebuilt
    // only on resize; Syndicate influence, cities, missions and operations are drawn every frame.
    const r = { hover: null, selected: null, pins: [] };
    NJ.render = r;

    const C = {
        sea: '#0e1d27', seaDark: '#08121a', grid: 'rgba(120, 170, 190, 0.07)',
        land: '#1b313d', landEdge: '#3b6677', ink: '#cfe3ea', inkSoft: 'rgba(190, 215, 225, 0.55)',
        syndicate: '255, 70, 60', hq: '#7ee0c3', route: 'rgba(126, 224, 195, 0.55)', gold: '#ffc857',
    };
    const FONT = '"Courier New", Courier, monospace';
    const RAD = Math.PI / 180;

    r.init = function (canvas) {
        r.canvas = canvas;
        r.ctx = canvas.getContext('2d');
        r.bg = document.createElement('canvas');
        r.resize();
    };

    r.resize = function () {
        const wrap = r.canvas.parentElement;
        const w = Math.max(200, wrap.clientWidth), h = Math.max(150, wrap.clientHeight);
        const dpr = window.devicePixelRatio || 1;
        r.w = w; r.h = h; r.dpr = dpr;
        r.canvas.style.width = w + 'px';
        r.canvas.style.height = h + 'px';
        r.canvas.width = Math.round(w * dpr);
        r.canvas.height = Math.round(h * dpr);
        r.bg.width = r.canvas.width;
        r.bg.height = r.canvas.height;
        // Fit the view box into the canvas, centred; land beyond it fills any spare room.
        const V = NJ.VIEW;
        const U = (V.e - V.w) * RAD, H = NJ.my(V.n) - NJ.my(V.s);
        r.k = Math.min(w / U, h / H);
        r.ox = (w - U * r.k) / 2 - V.w * RAD * r.k;
        r.oy = (h - H * r.k) / 2 + NJ.my(V.n) * r.k;
        drawBackground();
    };

    const X = (lon) => r.ox + lon * RAD * r.k;
    const Y = (lat) => r.oy - NJ.my(lat) * r.k;
    r.X = X; r.Y = Y;
    r.xy = (p) => [X(p.lon), Y(p.lat)];

    function drawBackground() {
        const ctx = r.bg.getContext('2d');
        const { w, h } = r;
        ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
        const g = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.1, w * 0.5, h * 0.5, w * 0.75);
        g.addColorStop(0, C.sea);
        g.addColorStop(1, C.seaDark);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = C.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let lon = -180; lon <= 180; lon += 15) { ctx.moveTo(X(lon), 0); ctx.lineTo(X(lon), h); }
        for (let lat = -75; lat <= 75; lat += 15) { ctx.moveTo(0, Y(lat)); ctx.lineTo(w, Y(lat)); }
        ctx.stroke();

        // Land, drawn twice more shifted a full turn so wide windows show no gaps.
        for (const shift of [-360, 0, 360]) {
            ctx.beginPath();
            for (const poly of NJ.LAND) {
                for (const ring of poly) {
                    for (let i = 0; i < ring.length; i += 2) {
                        const x = X(ring[i] + shift), y = Y(ring[i + 1]);
                        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    }
                    ctx.closePath();
                }
            }
            ctx.fillStyle = C.land;
            ctx.fill('evenodd');
            ctx.strokeStyle = C.landEdge;
            ctx.lineWidth = 0.8;
            ctx.stroke();
        }

        // Scan lines, for the feel of a plotting screen.
        ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
        for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    }

    function diamond(ctx, x, y, s) {
        ctx.beginPath();
        ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y);
        ctx.closePath();
    }

    function label(ctx, text, x, y, side, color, size) {
        ctx.font = (size || 11) + 'px ' + FONT;
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(8, 18, 26, 0.85)';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        const put = (t, x, y) => { ctx.strokeText(t, x, y); ctx.fillText(t, x, y); };
        const d = 9;
        if (side === 'l') { ctx.textAlign = 'right'; put(text, x - d, y); }
        else if (side === 't') { ctx.textAlign = 'center'; put(text, x, y - d - 2); }
        else if (side === 'b') { ctx.textAlign = 'center'; put(text, x, y + d + 3); }
        else { ctx.textAlign = 'left'; put(text, x + d, y); }
    }

    r.draw = function (time) {
        const ctx = r.ctx;
        const s = NJ.game.s;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(r.bg, 0, 0);
        ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
        r.pins = [];
        if (!s) return;
        const unit = Math.max(0.75, Math.min(1.3, r.k / 230)); // scale marks a little with the map

        // Syndicate influence: a red haze round each city of a region it still holds.
        for (const c of NJ.CITIES) {
            const inf = s.influence[c.region] / 100;
            if (inf <= 0) continue;
            const [x, y] = r.xy(c);
            const rad = (26 + 22 * inf) * unit;
            const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
            gr.addColorStop(0, 'rgba(' + C.syndicate + ',' + (0.30 * inf + 0.05) + ')');
            gr.addColorStop(1, 'rgba(' + C.syndicate + ',0)');
            ctx.fillStyle = gr;
            ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        }

        // Routes from HQ to every operation, with a pulse running along them.
        const [hx, hy] = r.xy(NJ.HQ);
        for (const op of s.ops) {
            const [x, y] = r.xy(NJ.game.place(op.m.city));
            const mx = (hx + x) / 2, my = (hy + y) / 2 - Math.hypot(x - hx, y - hy) * 0.18;
            ctx.strokeStyle = C.route;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 5]);
            ctx.lineDashOffset = -time * 14;
            ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(mx, my, x, y); ctx.stroke();
            ctx.setLineDash([]);
        }

        // Cities.
        for (const c of NJ.CITIES) {
            const [x, y] = r.xy(c);
            ctx.fillStyle = s.influence[c.region] > 0 ? 'rgba(255, 150, 140, 0.8)' : C.hq;
            ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
            label(ctx, c.hq ? c.name + ' (HQ)' : c.name, x, y, c.label, c.hq ? C.hq : C.inkSoft, Math.round(11 * unit));
        }
        // HQ.
        ctx.strokeStyle = C.hq;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hx - 6, hy - 6, 12, 12);

        // The atoll, once found.
        if (s.finalShown) {
            const [x, y] = r.xy(NJ.ATOLL);
            ctx.fillStyle = C.land; ctx.strokeStyle = C.landEdge; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.ellipse(x, y, 7, 4, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            label(ctx, NJ.ATOLL.name, x, y + 16 * unit, 'b', s.won ? C.hq : 'rgba(255, 120, 110, 0.9)', Math.round(11 * unit));
        }

        // Open missions.
        for (const m of s.missions) {
            const p = NJ.game.place(m.city);
            const [x, y] = r.xy(p);
            const left = m.expires - s.t;
            const blink = left < 60 && Math.sin(time * 8) < 0;
            const sel = r.selected === m.id;
            const hov = r.hover === m.id;
            if (m.final) {
                const pulse = 1 + 0.25 * Math.sin(time * 3);
                ctx.strokeStyle = 'rgba(255, 90, 80, 0.9)';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.arc(x, y, 13 * pulse * unit, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.arc(x, y, 6 * unit, 0, Math.PI * 2); ctx.stroke();
                for (let i = 0; i < 4; i++) {
                    const a = i * Math.PI / 2;
                    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 9 * unit, y + Math.sin(a) * 9 * unit);
                    ctx.lineTo(x + Math.cos(a) * 19 * unit, y + Math.sin(a) * 19 * unit); ctx.stroke();
                }
            } else {
                const col = m.rescue ? '#ff6b6b' : NJ.SKILL[m.skill].color;
                const size = (6 + m.tier * 0.6) * unit * (hov || sel ? 1.25 : 1);
                if (m.rescue) {
                    ctx.strokeStyle = 'rgba(255, 90, 90, ' + (0.4 + 0.4 * Math.sin(time * 5)) + ')';
                    ctx.lineWidth = 2;
                    ctx.beginPath(); ctx.arc(x, y, size + 7, 0, Math.PI * 2); ctx.stroke();
                }
                diamond(ctx, x, y, size);
                ctx.fillStyle = blink ? 'rgba(20, 30, 40, 0.9)' : col;
                ctx.fill();
                ctx.strokeStyle = '#0a1219';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                // Tier pips.
                ctx.fillStyle = C.ink;
                for (let i = 0; i < m.tier; i++) {
                    ctx.beginPath(); ctx.arc(x - (m.tier - 1) * 2.5 + i * 5, y - size - 5, 1.6, 0, Math.PI * 2); ctx.fill();
                }
            }
            if (sel) {
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([3, 3]);
                ctx.lineDashOffset = -time * 10;
                ctx.beginPath(); ctx.arc(x, y, 17 * unit, 0, Math.PI * 2); ctx.stroke();
                ctx.setLineDash([]);
            }
            r.pins.push({ x, y, id: m.id, kind: 'mission' });
        }

        // Operations under way: a ring that fills as the clock runs down.
        for (const op of s.ops) {
            const [x, y] = r.xy(NJ.game.place(op.m.city));
            const f = NJ.clamp((s.t - op.start) / (op.end - op.start), 0, 1);
            const rad = 11 * unit;
            ctx.fillStyle = 'rgba(8, 18, 26, 0.85)';
            ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(126, 224, 195, 0.25)';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = r.hover === op.id ? '#ffffff' : C.hq;
            ctx.beginPath(); ctx.arc(x, y, rad, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
            ctx.fillStyle = C.ink;
            ctx.font = 'bold ' + Math.round(11 * unit) + 'px ' + FONT;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(String(op.agents.length), x, y + 0.5);
            r.pins.push({ x, y, id: op.id, kind: 'op' });
        }
    };

    // The pin nearest a point on the map, if close enough.
    r.hit = function (px, py) {
        let best = null, bd = 18 * 18;
        for (const p of r.pins) {
            const d = (p.x - px) ** 2 + (p.y - py) ** 2;
            if (d < bd) { bd = d; best = p; }
        }
        return best;
    };
})(window.NJ);
