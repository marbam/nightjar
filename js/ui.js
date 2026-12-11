window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    // Header, side panel (active operations + tabs), toasts, tooltip and modals. Panels are built
    // as HTML strings and only written to the page when they change; actions fire on pointerdown
    // so a redraw between press and release can't swallow a click.
    const ui = { tab: 'missions', plan: null, armed: null, lastBuild: 0, cache: {} };
    NJ.ui = ui;
    const g = () => NJ.game;
    const S = () => NJ.game.s;
    const esc = NJ.esc;
    const $ = (id) => document.getElementById(id);

    // ---------------------------------------------------------------- small pieces

    function tag(skillId, extra) {
        const k = NJ.SKILL[skillId];
        return '<span class="tag" style="--c:' + k.color + '">' + k.name + (extra ? ' ' + extra : '') + '</span>';
    }
    function badge(a) {
        return '<span class="badge" style="--c:' + NJ.SKILL[a.spec].color + '">' + esc(NJ.initials(a.name)) + '</span>';
    }
    function stars(n) { return '<span class="stars">' + '★'.repeat(n) + '<i>' + '★'.repeat(5 - n) + '</i></span>'; }
    function bar(f, cls) { return '<div class="bar ' + (cls || '') + '"><i style="width:' + (NJ.clamp(f, 0, 1) * 100).toFixed(1) + '%"></i></div>'; }
    function btn(act, arg, text, opts) {
        opts = opts || {};
        return '<button type="button" data-act="' + act + '"' + (arg !== undefined ? ' data-arg="' + esc(arg) + '"' : '')
            + (opts.off ? ' disabled' : '') + (opts.cls ? ' class="' + opts.cls + '"' : '') + (opts.title ? ' title="' + esc(opts.title) + '"' : '') + '>' + text + '</button>';
    }
    function chanceClass(p) { return p >= 80 ? 'good' : p >= 50 ? 'fair' : 'poor'; }
    function status(a) {
        const s = S();
        if (a.status === 'away') {
            const op = s.ops.find((o) => o.id === a.op);
            return '<span class="st away">On mission' + (op ? ' · ' + NJ.clock(op.end - s.t) : '') + '</span>';
        }
        if (a.status === 'low') return '<span class="st hurt">Lying low · ' + NJ.clock(a.until - s.t) + '</span>';
        if (a.status === 'hurt') return '<span class="st hurt">Recovering · ' + NJ.clock(a.until - s.t) + '</span>';
        if (a.status === 'captured') return '<span class="st caught">Captured in ' + esc(NJ.CITY[a.city] ? NJ.CITY[a.city].name : '?') + ' · ' + NJ.clock(a.until - s.t) + ' to rescue</span>';
        return '<span class="st idle">Ready</span>';
    }
    // An agent's chance of being blown on 1-star and 5-star missions, as "a–b%".
    function blownRange(a) {
        const lo = Math.round(100 * g().blown(a, { tier: 1 })), hi = Math.round(100 * g().blown(a, { tier: 5 }));
        return lo === hi ? lo + '%' : lo + '–' + hi + '%';
    }

    // ---------------------------------------------------------------- header

    function header() {
        const s = S();
        const inc = g().income();
        return '<span title="Funds"><b>' + NJ.money(s.funds) + '</b>' + (inc ? ' <small>+' + NJ.money(inc * 60) + '/min</small>' : '') + '</span>'
            + '<span title="Intel"><b>' + NJ.int(s.intel) + '</b> intel</span>'
            + '<span title="Agents / room in the safehouses"><b>' + s.agents.length + '/' + g().capacity() + '</b> agents</span>'
            + '<span title="Regions free of the Syndicate"><b>' + g().freed() + '/6</b> regions free</span>';
    }

    function controls() {
        const s = S();
        return [1, 3, 10].map((v) => btn('speed', v, v + '×', { cls: s.speed === v ? 'on' : '', title: 'Clock speed (key ' + ([1, 3, 10].indexOf(v) + 1) + ')' })).join('')
            + btn('sound', undefined, s.settings.sound ? '♪ on' : '♪ off', { cls: 'snd' });
    }

    // ---------------------------------------------------------------- active operations

    function opsList() {
        const s = S();
        if (!s.ops.length) return '<div class="none">No operations under way. Pick a mission and send a team.</div>';
        return s.ops.slice().sort((a, b) => a.end - b.end).map((op) => {
            const left = op.end - s.t;
            const f = (s.t - op.start) / (op.end - op.start);
            const team = op.agents.map(g().agent).filter(Boolean).map(badge).join('');
            return '<div class="op' + (op.m.final ? ' final' : '') + '">'
                + '<div class="op-top"><span class="op-title">' + esc(op.m.title) + '</span><span class="op-time">' + NJ.clock(left) + '</span></div>'
                + '<div class="op-mid"><span class="team">' + team + '</span><span class="op-city">' + esc(g().place(op.m.city).name) + '</span>'
                + '<span class="pct ' + chanceClass(op.chance) + '">' + op.chance + '%</span></div>'
                + bar(f, 'thin') + '</div>';
        }).join('');
    }

    // ---------------------------------------------------------------- missions tab

    function missionList() {
        const s = S();
        const ms = s.missions.slice().sort((a, b) => (b.final ? 1 : 0) - (a.final ? 1 : 0) || (b.rescue ? 1 : 0) - (a.rescue ? 1 : 0) || a.expires - b.expires);
        let h = '<div class="hint">Click a mission here or on the map to plan it. New missions turn up every so often; unclaimed ones expire.</div>';
        if (!ms.length) h += '<div class="none">No open missions right now. More will come in shortly.</div>';
        for (const m of ms) {
            const p = g().place(m.city);
            const best = bestTeam(m);
            const pct = best.length ? g().chance(m, best, 0) : 0;
            h += '<div class="mrow' + (m.rescue ? ' rescue' : '') + (m.final ? ' final' : '') + '" data-act="pick" data-arg="' + m.id + '">'
                + '<div class="mrow-top"><span class="mtitle">' + esc(m.title) + '</span>' + (m.final ? '' : stars(m.tier)) + '</div>'
                + '<div class="mrow-sub">' + (m.final ? '<span class="tag" style="--c:#ff6b6b">Final</span>' : tag(m.skill) + (m.skill2 ? tag(m.skill2) : ''))
                + '<span class="where">' + esc(p.name) + '</span>'
                + (m.final ? '' : '<span class="exp' + (m.expires - s.t < 60 ? ' soon' : '') + '">' + NJ.clock(m.expires - s.t) + '</span>')
                + '<span class="best ' + chanceClass(pct) + '" title="Best chance with the agents free now">' + (best.length ? pct + '%' : '–') + '</span></div></div>';
        }
        return h;
    }

    // The strongest team of free agents for a mission, chosen greedily.
    function bestTeam(m) {
        const free = g().idle().filter((a) => !m.final || a.level >= NJ.FINAL.minLevel);
        free.sort((a, b) => g().agentPower(b, m) - g().agentPower(a, m));
        let team = free.slice(0, g().slots(m));
        if (m.req && !team.some((a) => a.spec === m.skill)) {
            const spec = free.find((a) => a.spec === m.skill);
            if (spec) team = team.slice(0, Math.max(0, g().slots(m) - 1)).concat(spec);
        }
        if (m.final && team.length === NJ.FINAL.team && new Set(team.map((a) => a.spec)).size < 4) {
            // Swap the weakest members for missing specialties if that helps.
            for (const k of NJ.SKILLS) {
                if (team.some((a) => a.spec === k.id)) continue;
                const cand = free.find((a) => a.spec === k.id && !team.includes(a));
                if (!cand) continue;
                const counts = {};
                team.forEach((a) => { counts[a.spec] = (counts[a.spec] || 0) + 1; });
                const drop = team.slice().reverse().find((a) => counts[a.spec] > 1);
                if (drop) team[team.indexOf(drop)] = cand;
            }
        }
        return team.map((a) => a.id);
    }
    ui.bestTeam = bestTeam;

    function planner() {
        const s = S();
        const p = ui.plan;
        const m = p.id === 'final' ? s.missions.find((x) => x.final) : g().mission(p.id);
        if (!m) {
            return btn('back', undefined, '‹ All missions', { cls: 'link' }) + '<div class="none">That mission is no longer open.</div>';
        }
        p.team = p.team.filter((id) => { const a = g().agent(id); return a && a.status === 'idle'; });
        const F = NJ.FINAL, T = NJ.TIER;
        const place = g().place(m.city);
        const pct = g().chance(m, p.team, p.boosts);
        const why = g().whyNot(m, p.team, p.boosts);
        const power = g().teamPower(m, p.team);
        let h = btn('back', undefined, '‹ All missions', { cls: 'link' });
        h += '<h2>' + esc(m.title) + '</h2>';
        h += '<div class="sub">' + esc(place.name) + (place.region ? ' · ' + esc(NJ.REGION[place.region].name) : '') + (m.final ? '' : ' · ' + stars(m.tier))
            + (m.final ? '' : ' · <span class="exp' + (m.expires - s.t < 60 ? ' soon' : '') + '">expires in ' + NJ.clock(m.expires - s.t) + '</span>') + '</div>';
        if (m.final) {
            h += '<p class="brief">Raid the Syndicate\'s island base and end this. Costs ' + NJ.money(F.funds) + ' and ' + NJ.int(F.intel)
                + ' intel at dispatch. A team of ' + F.team + ', each level ' + F.minLevel + ' or higher. Every agent counts their full strength, and a team covering all four specialties gets +' + Math.round((F.allFour - 1) * 100) + '%. If it fails, the team comes home hurt and the money is gone.</p>';
        } else {
            h += '<div class="tags">' + tag(m.skill, '×' + NJ.RULES.matchPrimary) + (m.skill2 ? tag(m.skill2, '×' + NJ.RULES.matchSecondary) : '')
                + (m.req ? '<span class="req' + (p.team.some((id) => g().agent(id).spec === m.skill) ? ' met' : '') + '">Needs a ' + NJ.SKILL[m.skill].name + ' specialist</span>' : '') + '</div>';
            if (m.rescue) h += '<p class="brief">Get ' + esc(g().agent(m.rescue) ? g().agent(m.rescue).name : 'them') + ' out before the trail goes cold. Fail, and there may be time to try again.</p>';
            h += '<div class="rewards">' + (m.funds ? '<span><b>' + NJ.money(m.funds) + '</b></span>' : '') + (m.intel ? '<span><b>' + m.intel + '</b> intel</span>' : '')
                + '<span><b>' + m.xp + '</b> XP each</span><span>takes <b>' + NJ.clock(m.dur) + '</b></span>'
                + (!m.rescue && s.influence[place.region] > 0 ? '<span>Syndicate −' + T.sway[m.tier] + '%</span>' : '') + '</div>';
        }
        h += '<div class="chance ' + chanceClass(pct) + '"><div class="big">' + pct + '%</div><div class="cbody">' + bar(pct / 100)
            + '<small>Team power ' + power.toFixed(1) + ' of ' + g().need(m) + (p.boosts ? ' + ' + p.boosts * NJ.RULES.boost + '% intel boost' : '') + '</small></div></div>';
        h += '<div class="teamline">Team ' + p.team.length + '/' + g().slots(m) + ' ' + p.team.map((id) => {
            const a = g().agent(id);
            return '<span class="chip" data-act="toggle" data-arg="' + id + '">' + badge(a) + esc(a.name.split(' ')[0]) + ' ✕</span>';
        }).join('') + '</div>';
        if (!m.final) {
            const d = NJ.TIER.danger[m.tier];
            h += '<div class="danger">Danger <b>' + d + '%</b> per agent, less ' + Math.round(NJ.RULES.coverStep * 100) + '% for each point of Cover. Blown agents lie low for '
                + NJ.clock(NJ.RULES.lieLow) + ' after a success; if the mission fails the risk doubles and blown means captured.</div>';
        }
        const bc = g().boostCost(m);
        h += '<div class="boostline">Intel boost ' + btn('boost', -1, '−', { off: !p.boosts }) + '<b>' + p.boosts + '</b>'
            + btn('boost', 1, '+', { off: p.boosts >= NJ.RULES.maxBoosts }) + '<small>+' + NJ.RULES.boost + '% each for ' + bc + ' intel</small></div>';
        h += '<div class="actions">' + btn('go', undefined, m.final ? 'Launch Operation Daybreak' : 'Dispatch', { cls: 'primary', off: !!why })
            + btn('auto', undefined, 'Best team') + btn('clear', undefined, 'Clear', { off: !p.team.length }) + '</div>';
        if (why) h += '<div class="why">' + esc(why) + '</div>';

        h += '<h3>Agents</h3>';
        const list = s.agents.slice().sort((a, b) => (a.status === 'idle' ? 0 : 1) - (b.status === 'idle' ? 0 : 1) || g().agentPower(b, m) - g().agentPower(a, m));
        for (const a of list) {
            const inTeam = p.team.includes(a.id);
            const free = a.status === 'idle';
            const contrib = g().agentPower(a, m) * (1 + g().lab());
            const low = m.final && a.level < F.minLevel;
            h += '<div class="arow' + (inTeam ? ' in' : '') + (free && !low ? '' : ' busy') + '"' + (free ? ' data-act="toggle" data-arg="' + a.id + '"' : '') + '>'
                + badge(a) + '<span class="aname">' + esc(a.name) + '<small>Lv ' + a.level + ' · ' + NJ.SKILL[a.spec].name + ' · Skill ' + a.skill + ' · Cover ' + a.cover + '</small></span>'
                + (free ? (m.final ? '' : '<span class="risk" title="Chance of being blown on this mission">' + Math.round(100 * g().blown(a, m)) + '%</span>') + '<span class="contrib">+' + contrib.toFixed(1) + '</span>' : status(a)) + '</div>';
        }
        return h;
    }

    // ---------------------------------------------------------------- agents tab

    function agentsTab() {
        const s = S();
        let h = '';
        const pending = s.agents.filter((a) => a.pts > 0).length;
        if (pending) h += '<div class="hint">' + pending + ' agent' + (pending > 1 ? 's have' : ' has') + ' promotion points to spend. Skill adds to their power on every mission. Cover cuts the chance of being blown (' + Math.round(NJ.RULES.coverStep * 100) + '% a point): blown agents lie low after a success, and are captured after a failure.</div>';
        for (const a of s.agents) {
            const need = NJ.xpNeed(a.level);
            h += '<div class="agent">'
                + '<div class="ahead">' + badge(a) + '<span class="aname">' + esc(a.name) + '<small>' + NJ.rank(a.level) + ' · Level ' + a.level + '</small></span>' + tag(a.spec) + '</div>'
                + (a.level < NJ.MAX_LEVEL ? '<div class="xp">' + bar(a.xp / need, 'thin') + '<small>' + a.xp + ' / ' + need + ' XP</small></div>' : '<div class="xp"><small>Top level</small></div>')
                + '<div class="astats"><span>Skill <b>' + a.skill + '</b></span><span>Cover <b>' + a.cover + '</b></span><span title="Chance of being spotted on a 1-star to 5-star mission. Spotted after a success: lies low for a while. After a failure the chance doubles, and spotted means captured.">Blown risk <b>' + blownRange(a) + '</b></span><span>Missions <b>' + a.wins + '/' + a.runs + '</b></span></div>'
                + '<div class="afoot">' + status(a)
                + (a.pts ? '<span class="pts">' + a.pts + ' pt' + (a.pts > 1 ? 's' : '') + btn('train', a.id + ':skill', '+ Skill', { cls: 'small' }) + btn('train', a.id + ':cover', '+ Cover', { cls: 'small' }) + '</span>' : '')
                + (a.status === 'idle' ? btn('retire', a.id, ui.armed === 'retire' + a.id ? 'Really retire?' : 'Retire', { cls: 'small ghost' + (ui.armed === 'retire' + a.id ? ' warn' : '') }) : '')
                + '</div></div>';
        }
        const room = s.agents.length < g().capacity();
        h += '<h3>Recruits</h3><div class="hint">' + (room ? 'Room for ' + (g().capacity() - s.agents.length) + ' more.' : 'The safehouses are full: expand them at HQ.')
            + ' A new face turns up in ' + NJ.clock(s.recruitAt - s.t) + '.</div>';
        s.recruits.forEach((r, i) => {
            const cost = g().hireCost(r);
            h += '<div class="arow recruit"><span class="badge" style="--c:' + NJ.SKILL[r.spec].color + '">' + esc(NJ.initials(r.name)) + '</span>'
                + '<span class="aname">' + esc(r.name) + '<small>Level ' + r.level + ' · ' + NJ.SKILL[r.spec].name + '</small></span>'
                + btn('hire', i, 'Hire ' + NJ.money(cost), { cls: 'small', off: !room || s.funds < cost }) + '</div>';
        });
        return h;
    }

    // ---------------------------------------------------------------- HQ tab

    function hqTab() {
        const s = S();
        let h = '<h3>The Syndicate\'s hold</h3>';
        for (const r of NJ.REGIONS) {
            const inf = s.influence[r.id];
            h += '<div class="region' + (inf <= 0 ? ' free' : '') + '"><span>' + esc(r.name) + '</span>' + bar(inf / 100, 'red') + '<b>' + (inf <= 0 ? 'Free' : inf + '%') + '</b></div>';
        }
        h += '<div class="hint">Every success weakens the Syndicate in that region. A freed region pays ' + NJ.money(NJ.RULES.stipend * 60) + ' a minute.</div>';

        h += '<h3>Upgrades</h3>';
        for (const [kind, u] of Object.entries(NJ.UPGRADES)) {
            const lvl = s.upgrades[kind];
            const maxed = lvl >= u.costs.length;
            h += '<div class="upg"><span class="uname">' + u.name + '<small>' + u.desc + '. Now: ' + u.fmt(u.values[lvl])
                + (maxed ? '' : '. Next: ' + u.fmt(u.values[lvl + 1])) + '</small></span>'
                + (maxed ? '<span class="maxed">Done</span>' : btn('upgrade', kind, NJ.money(u.costs[lvl]), { cls: 'small', off: s.funds < u.costs[lvl] })) + '</div>';
        }

        h += '<h3>Operation Daybreak</h3><div class="final-box">';
        if (s.won) {
            h += '<p>The Syndicate is finished. The network carries on for the fun of it.</p>';
        } else {
            h += '<p>The Syndicate answers to a hidden base. To take it you will need:</p><ul class="checks">';
            for (const c of g().finalChecks()) h += '<li class="' + (c.ok ? 'ok' : '') + '">' + esc(c.label) + ' <small>' + esc(c.note) + '</small></li>';
            h += '</ul>';
            const open = s.missions.some((m) => m.final);
            const running = s.ops.some((o) => o.m.final);
            h += running ? '<p class="note">Operation Daybreak is under way.</p>' : btn('final', undefined, 'Plan Operation Daybreak', { cls: 'primary', off: !open });
        }
        h += '</div>';

        const st = s.stats;
        h += '<h3>Record</h3><div class="record">'
            + '<span>Missions <b>' + st.wins + '/' + st.ops + '</b></span><span>Captured <b>' + st.captured + '</b></span>'
            + '<span>Rescued <b>' + st.rescued + '</b></span><span>Lost <b>' + st.lost + '</b></span>'
            + '<span>Earned <b>' + NJ.money(st.earned) + '</b></span><span>Time <b>' + NJ.clock(s.t) + '</b></span></div>';

        h += '<h3>Settings</h3><div class="settings">'
            + '<label><input type="checkbox" data-act="offline"' + (s.settings.offline ? ' checked' : '') + '> Time passes while the game is closed (at 1×, up to ' + NJ.RULES.offlineCap / 3600 + ' hours)</label>'
            + btn('newgame', undefined, ui.armed === 'newgame' ? 'Really start again?' : 'New game', { cls: 'small ghost' + (ui.armed === 'newgame' ? ' warn' : '') }) + '</div>';
        return h;
    }

    // ---------------------------------------------------------------- log tab

    function logTab() {
        const s = S();
        return '<div class="log">' + s.log.slice().reverse().map((e) => '<div class="le ' + e.kind + '"><span class="lt">' + NJ.clock(e.t) + '</span>' + esc(e.text) + '</div>').join('') + '</div>';
    }

    // ---------------------------------------------------------------- refresh

    function put(id, html) {
        if (ui.cache[id] === html) return;
        ui.cache[id] = html;
        $(id).innerHTML = html;
    }

    ui.refresh = function (force) {
        const s = S();
        if (!s) return;
        drainEvents();
        const now = performance.now();
        if (!force && now - ui.lastBuild < 200) return;
        ui.lastBuild = now;
        put('stats', header());
        put('controls', controls());
        put('ops', opsList());
        $('opscount').textContent = s.ops.length ? '(' + s.ops.length + ')' : '';
        for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.arg === ui.tab);
        const pending = s.agents.some((a) => a.pts > 0);
        document.querySelector('#tabs [data-arg="agents"]').classList.toggle('dot', pending);
        document.querySelector('#tabs [data-arg="hq"]').classList.toggle('dot', s.missions.some((m) => m.final));
        let html;
        if (ui.tab === 'missions') html = ui.plan ? planner() : missionList();
        else if (ui.tab === 'agents') html = agentsTab();
        else if (ui.tab === 'hq') html = hqTab();
        else html = logTab();
        put('panel', html);
        NJ.render.selected = ui.plan ? ui.plan.id : null;
        if (s.won && !s.wonShown) { s.wonShown = true; victory(); }
    };

    function drainEvents() {
        const evs = g().events.splice(0);
        for (const e of evs) {
            toast(e.text, e.kind);
            const snd = { dispatch: 'dispatch', win: 'win', fail: 'fail', level: 'level', freed: 'freed', bad: 'bad', final: 'freed', won: 'freed' }[e.kind];
            if (snd) NJ.sound.play(snd);
        }
    }

    function toast(text, kind) {
        const box = $('toasts');
        const el = document.createElement('div');
        el.className = 'toast ' + kind;
        el.textContent = text;
        box.appendChild(el);
        while (box.children.length > 5) box.removeChild(box.firstChild);
        setTimeout(() => el.classList.add('out'), 4200);
        setTimeout(() => el.remove(), 4800);
    }
    ui.toast = toast;

    // ---------------------------------------------------------------- actions

    ui.selectMission = function (id) {
        if (!ui.plan || ui.plan.id !== id) ui.plan = { id, team: [], boosts: 0 };
        const m = id === 'final' ? S().missions.find((x) => x.final) : g().mission(id);
        if (m && !ui.plan.team.length) ui.plan.team = bestTeam(m);
        ui.tab = 'missions';
        $('panel').scrollTop = 0;
    };

    const ACTIONS = {
        tab(arg) { ui.tab = arg; $('panel').scrollTop = 0; },
        pick(arg) { ui.selectMission(arg === 'final' ? 'final' : Number(arg)); },
        back() { ui.plan = null; },
        toggle(arg) {
            const id = Number(arg), p = ui.plan;
            if (!p) return;
            const m = p.id === 'final' ? S().missions.find((x) => x.final) : g().mission(p.id);
            if (p.team.includes(id)) p.team = p.team.filter((x) => x !== id);
            else if (m && p.team.length < g().slots(m)) p.team.push(id);
            else toast('The team is full', 'info');
        },
        boost(arg) { if (ui.plan) ui.plan.boosts = NJ.clamp(ui.plan.boosts + Number(arg), 0, NJ.RULES.maxBoosts); },
        auto() {
            const p = ui.plan;
            const m = p && (p.id === 'final' ? S().missions.find((x) => x.final) : g().mission(p.id));
            if (m) p.team = bestTeam(m);
        },
        clear() { if (ui.plan) ui.plan.team = []; },
        go() {
            const p = ui.plan;
            if (!p) return;
            const why = g().dispatch(p.id, p.team, p.boosts);
            if (why) { toast(why, 'fail'); return; }
            ui.plan = null;
            g().save();
        },
        train(arg) { const [id, what] = arg.split(':'); g().train(Number(id), what); },
        hire(arg) { const why = g().hire(Number(arg)); if (why) toast(why, 'fail'); else NJ.sound.play('dispatch'); },
        retire(arg) {
            if (ui.armed !== 'retire' + arg) { ui.armed = 'retire' + arg; return true; }
            g().dismiss(Number(arg));
        },
        upgrade(arg) { const why = g().upgrade(arg); if (why) toast(why, 'fail'); else NJ.sound.play('level'); },
        final() { ui.selectMission('final'); },
        speed(arg) { g().setSpeed(Number(arg)); },
        sound() { S().settings.sound = !S().settings.sound; },
        offline() { S().settings.offline = !S().settings.offline; },
        newgame() {
            if (ui.armed !== 'newgame') { ui.armed = 'newgame'; return true; }
            g().wipe(); g().newGame(); ui.plan = null; ui.tab = 'missions'; NJ.render.resize();
        },
        // Modal buttons.
        begin() { closeModal(); g().blocked = false; },
        fresh() { closeModal(); g().newGame(); },
        close() { closeModal(); },
    };

    function onAction(e) {
        const el = e.target.closest('[data-act]');
        if (!el || el.disabled) return;
        if (e.type === 'pointerdown' && e.button !== 0) return;
        if (el.type === 'checkbox' && e.type === 'pointerdown') return; // checkboxes use 'change'
        e.preventDefault();
        NJ.sound.unlock();
        const fn = ACTIONS[el.dataset.act];
        if (!fn) return;
        const keepArmed = fn(el.dataset.arg);
        if (!keepArmed) ui.armed = null;
        NJ.sound.play('click');
        ui.refresh(true);
    }

    // ---------------------------------------------------------------- modals

    function modal(html) {
        const m = $('modal');
        m.innerHTML = '<div class="card">' + html + '</div>';
        m.hidden = false;
    }
    function closeModal() { $('modal').hidden = true; $('modal').innerHTML = ''; }

    ui.intro = function (hasSave) {
        let h = '<div class="logo">NIGHTJAR</div><div class="tagline">A spy network, 1963</div>'
            + '<p>The Meridian Syndicate has a hand in every capital: bankers, police chiefs, harbour masters. From a quiet office in Lisbon, you run the network that will take it apart.</p>'
            + '<ul class="howto"><li>Missions turn up in cities across the map. Each needs certain <b>specialties</b> and shows your <b>chance of success</b> as you pick a team.</li>'
            + '<li>Teams go out in <b>real time</b>. When the clock runs down you get money, intel and experience. Agents level up and grow stronger.</li>'
            + '<li>Every mission has a <b>danger</b> rating. Agents whose cover is blown must lie low for a while, or are <b>captured</b> if the mission fails. Rescue them before the trail goes cold.</li>'
            + '<li>Drive the Syndicate out of all six regions, build up money, intel and veteran agents, then launch <b>Operation Daybreak</b>.</li></ul>';
        if (hasSave) {
            const a = g().away;
            if (a) {
                h += '<div class="away"><b>While you were away (' + NJ.span(a.sec) + '):</b>' + (a.entries.length ? a.entries.slice(-8).map((e) => '<div class="le ' + e.kind + '">' + esc(e.text) + '</div>').join('') : '<div class="le">Nothing to report.</div>') + '</div>';
            }
            h += '<div class="actions">' + btn('begin', undefined, 'Continue', { cls: 'primary' }) + btn('fresh', undefined, 'New game', { cls: 'ghost' }) + '</div>';
        } else {
            h += '<div class="actions">' + btn('fresh', undefined, 'Open the network', { cls: 'primary' }) + '</div>';
        }
        modal(h);
    };

    function victory() {
        const s = S(), st = s.stats;
        modal('<div class="logo">DAYBREAK</div><div class="tagline">The Meridian Syndicate is finished</div>'
            + '<p>Meridian Atoll is in flames and the Syndicate\'s ledgers are on their way to Lisbon. The network did it in ' + NJ.span(s.t)
            + ' of operations, with ' + st.wins + ' successful missions out of ' + st.ops + '.</p>'
            + '<div class="record"><span>Agents captured <b>' + st.captured + '</b></span><span>Rescued <b>' + st.rescued + '</b></span><span>Lost <b>' + st.lost + '</b></span><span>Earned <b>' + NJ.money(st.earned) + '</b></span></div>'
            + '<p>You can carry on running missions, or start a new network from the HQ tab.</p>'
            + '<div class="actions">' + btn('close', undefined, 'Carry on', { cls: 'primary' }) + '</div>');
    }

    // ---------------------------------------------------------------- init

    ui.init = function () {
        document.addEventListener('pointerdown', onAction);
        document.addEventListener('change', (e) => { if (e.target.dataset && e.target.dataset.act === 'offline') { ACTIONS.offline(); ui.refresh(true); } });
        document.addEventListener('click', (e) => { if (e.target.closest('[data-act]')) e.preventDefault(); });

        const canvas = $('map'), tip = $('tip');
        const pos = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
        canvas.addEventListener('pointermove', (e) => {
            const [x, y] = pos(e);
            const hit = NJ.render.hit(x, y);
            NJ.render.hover = hit ? hit.id : null;
            canvas.style.cursor = hit ? 'pointer' : 'default';
            if (!hit) { tip.hidden = true; return; }
            const s = S();
            let html;
            if (hit.kind === 'mission') {
                const m = s.missions.find((q) => q.id === hit.id);
                if (!m) { tip.hidden = true; return; }
                html = '<b>' + esc(m.title) + '</b><br>' + esc(g().place(m.city).name) + (m.final ? '' : ' · ' + '★'.repeat(m.tier) + ' · ' + NJ.SKILL[m.skill].name
                    + (m.skill2 ? ' + ' + NJ.SKILL[m.skill2].name : '') + '<br>Expires in ' + NJ.clock(m.expires - s.t));
            } else {
                const op = s.ops.find((o) => o.id === hit.id);
                if (!op) { tip.hidden = true; return; }
                html = '<b>' + esc(op.m.title) + '</b><br>' + op.agents.map((id) => esc(g().agent(id).name)).join(', ') + '<br>' + op.chance + '% · ' + NJ.clock(op.end - s.t) + ' to go';
            }
            tip.innerHTML = html;
            tip.hidden = false;
            tip.style.left = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8) + 'px';
            tip.style.top = (e.clientY + 14) + 'px';
        });
        canvas.addEventListener('pointerleave', () => { tip.hidden = true; NJ.render.hover = null; });
        canvas.addEventListener('pointerdown', (e) => {
            NJ.sound.unlock();
            const [x, y] = pos(e);
            const hit = NJ.render.hit(x, y);
            if (hit && hit.kind === 'mission') { ui.selectMission(hit.id); NJ.sound.play('click'); }
            else if (!hit) ui.plan = null;
            ui.refresh(true);
        });

        document.addEventListener('keydown', (e) => {
            if (!S() || !$('modal').hidden) return;
            if (e.key === '1' || e.key === '2' || e.key === '3') { g().setSpeed([1, 3, 10][Number(e.key) - 1]); ui.refresh(true); }
            else if (e.key === 'Escape') { ui.plan = null; ui.refresh(true); }
        });
    };
})(window.NJ);
