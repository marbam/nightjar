window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    // Game state and rules. Everything that changes the game goes through here; time moves in
    // advance(), one second (or less) at a time, so every event happens in order.
    const SAVE_KEY = 'nightjar.save';
    const VERSION = 1;
    const R = NJ.RULES, T = NJ.TIER, F = NJ.FINAL;
    const rng = NJ.rng;

    const g = { s: null, events: [], away: null, blocked: true };
    NJ.game = g;

    // ---------------------------------------------------------------- setup

    function newState() {
        return {
            v: VERSION, t: 0, savedAt: Date.now(),
            funds: R.startFunds, intel: 0,
            agents: [], missions: [], ops: [], recruits: [],
            nextId: 1, hired: 0,
            influence: Object.fromEntries(NJ.REGIONS.map((r) => [r.id, 100])),
            upgrades: { safehouse: 0, lab: 0, medic: 0 },
            spawnAt: 0, recruitAt: R.recruitEvery,
            log: [], logN: 0,
            stats: { ops: 0, wins: 0, fails: 0, captured: 0, rescued: 0, lost: 0, earned: 0 },
            won: null, speed: 1,
            settings: { offline: true, sound: true },
        };
    }

    g.newGame = function () {
        g.s = newState();
        g.events = [];
        g.away = null;
        const s = g.s;
        // Three recruits to start: one each of three specialties, the fourth comes by hiring.
        const specs = NJ.SKILLS.map((k) => k.id).sort(() => rng() - 0.5).slice(0, 3);
        for (const spec of specs) s.agents.push(makeAgent(1, spec));
        for (let i = 0; i < 3; i++) s.recruits.push(makeRecruit());
        spawnMission(1); spawnMission(1); spawnMission(1); spawnMission(2);
        s.spawnAt = R.spawnEvery;
        log('info', 'The Nightjar network opens for business in Lisbon. The Meridian Syndicate holds every region.');
        g.blocked = false;
        g.save();
    };

    // Load the save (if any), catching up on the time that passed while the game was closed.
    g.load = function () {
        const saved = NJ.store.get(SAVE_KEY);
        if (!saved || saved.v !== VERSION) return false;
        g.s = saved;
        g.events = [];
        if (saved.settings.offline && !saved.won) {
            const sec = Math.min(R.offlineCap, Math.max(0, (Date.now() - saved.savedAt) / 1000));
            if (sec > 5) {
                const mark = saved.logN;
                g.advance(sec);
                g.away = { sec, entries: g.s.log.filter((e) => e.n > mark) };
            }
        }
        g.events = [];
        return true;
    };

    g.save = function () {
        if (!g.s) return;
        g.s.savedAt = Date.now();
        NJ.store.set(SAVE_KEY, g.s);
    };
    g.hasSave = () => !!NJ.store.get(SAVE_KEY);
    g.wipe = () => NJ.store.remove(SAVE_KEY);

    // ---------------------------------------------------------------- helpers

    function log(kind, text) {
        const s = g.s;
        s.logN++;
        s.log.push({ n: s.logN, t: s.t, kind, text });
        if (s.log.length > 250) s.log.splice(0, s.log.length - 250);
    }
    g.log = log;

    function event(kind, text) { g.events.push({ kind, text }); }

    function uniqueName() {
        const taken = new Set(g.s.agents.map((a) => a.name).concat(g.s.recruits.map((r) => r.name)));
        for (let i = 0; i < 50; i++) {
            const n = rng.pick(NJ.FIRST) + ' ' + rng.pick(NJ.LAST);
            if (!taken.has(n)) return n;
        }
        return rng.pick(NJ.FIRST) + ' ' + rng.pick(NJ.LAST);
    }

    function makeAgent(level, spec, name) {
        return {
            id: g.s.nextId++, name: name || uniqueName(), spec: spec || rng.pick(NJ.SKILLS).id,
            level, xp: 0, skill: 0, cover: 0, pts: level - 1,
            status: 'idle', until: 0, op: null, city: null,
            runs: 0, wins: 0, joined: g.s.t,
        };
    }

    function makeRecruit() {
        const s = g.s;
        let level = 1;
        if (rng.chance(0.25)) level++;
        if (s.stats.wins > 15 && rng.chance(0.35)) level++;
        if (s.stats.wins > 40 && rng.chance(0.35)) level++;
        return { name: uniqueName(), spec: rng.pick(NJ.SKILLS).id, level };
    }

    g.agent = (id) => g.s.agents.find((a) => a.id === id);
    g.mission = (id) => g.s.missions.find((m) => m.id === id);
    g.place = (id) => (id === 'atoll' ? NJ.ATOLL : NJ.CITY[id]);
    g.capacity = () => NJ.UPGRADES.safehouse.values[g.s.upgrades.safehouse];
    g.lab = () => NJ.UPGRADES.lab.values[g.s.upgrades.lab];
    g.medic = () => NJ.UPGRADES.medic.values[g.s.upgrades.medic];
    g.freed = () => NJ.REGIONS.filter((r) => g.s.influence[r.id] <= 0).length;
    g.income = () => g.freed() * R.stipend; // $ per second
    g.idle = () => g.s.agents.filter((a) => a.status === 'idle');
    g.hireCost = (r) => Math.round(R.hireBase * Math.pow(R.hireGrowth, g.s.hired) * (1 + 0.6 * (r.level - 1)) / 50) * 50;
    g.boostCost = (m) => (m.final ? F.boostCost : T.boostCost[m.tier]);

    // ---------------------------------------------------------------- missions

    // Cities with nothing going on: no open mission and no operation under way.
    function freeCities() {
        const busy = new Set(g.s.missions.map((m) => m.city).concat(g.s.ops.map((o) => o.m.city)));
        return NJ.CITIES.filter((c) => !busy.has(c.id));
    }

    function pickTier() {
        // Aim missions at what the network's best agents can manage, with some spread.
        const best = g.s.agents.filter((a) => a.status !== 'captured').map((a) => a.level + a.skill * 0.5).sort((a, b) => b - a).slice(0, 3);
        const avg = best.length ? best.reduce((x, y) => x + y, 0) / best.length : 1;
        const centre = 1 + (avg - 1) / 2;
        return NJ.clamp(Math.round(centre + rng.gauss() * 0.8), 1, 5);
    }

    function title(skill) {
        return rng.pick(NJ.TITLES[skill]).replace('{p}', rng.pick(NJ.PLACES));
    }

    function spawnMission(tier) {
        const s = g.s;
        const free = freeCities();
        if (!free.length) return null;
        // Cities in regions the Syndicate still holds come up three times as often.
        const weights = free.map((c) => (s.influence[c.region] > 0 ? 3 : 1));
        let r = rng() * weights.reduce((a, b) => a + b, 0), city = free[0];
        for (let i = 0; i < free.length; i++) { r -= weights[i]; if (r <= 0) { city = free[i]; break; } }
        tier = tier || pickTier();
        const skill = rng.pick(NJ.SKILLS).id;
        let skill2 = null;
        if (tier >= 2 && rng.chance(0.6)) skill2 = rng.pick(NJ.SKILLS.filter((k) => k.id !== skill)).id;
        const m = {
            id: s.nextId++, city: city.id, tier, skill, skill2,
            req: tier >= 3 && rng.chance(0.4), // needs at least one agent of the main specialty
            title: title(skill),
            dur: Math.round(T.dur[tier] * rng.range(0.85, 1.15)),
            expires: s.t + 150 + tier * 30 + rng() * 90,
            funds: Math.round(T.funds[tier] * rng.range(0.8, 1.2) / 10) * 10,
            intel: Math.round(T.intel[tier] * rng.range(0.8, 1.2)),
            xp: T.xp[tier],
        };
        s.missions.push(m);
        return m;
    }
    g.spawnMission = spawnMission;

    function spawnRescue(agent) {
        const s = g.s;
        // Held where they were taken, or the nearest free city in that region.
        let city = NJ.CITY[agent.city];
        const free = freeCities();
        if (!free.includes(city)) city = free.find((c) => c.region === city.region) || free[0] || city;
        const tier = NJ.clamp(1 + Math.ceil(agent.level / 3), 2, 5);
        const skill = rng.pick(['stealth', 'combat', 'combat', 'tech', 'charm']);
        s.missions.push({
            id: s.nextId++, city: city.id, tier, skill, skill2: null, req: false,
            title: 'Rescue ' + agent.name, rescue: agent.id,
            dur: Math.round(T.dur[tier] * 0.8), expires: agent.until,
            funds: 0, intel: 0, xp: T.xp[tier],
        });
    }

    function openTarget() {
        const active = g.s.agents.filter((a) => a.status !== 'captured').length;
        return Math.min(9, 3 + Math.floor(active / 2));
    }

    function finalMission() {
        return { id: 'final', final: true, city: 'atoll', tier: 5, skill: null, skill2: null, req: false,
            title: 'Operation Daybreak', dur: F.dur, expires: Infinity, funds: 0, intel: 0, xp: 400 };
    }

    // ---------------------------------------------------------------- success chances

    g.agentPower = function (a, m) {
        const base = a.level + a.skill;
        if (m.final) return base;
        const mult = a.spec === m.skill ? R.matchPrimary : a.spec === m.skill2 ? R.matchSecondary : 1;
        return base * mult;
    };

    g.teamPower = function (m, ids) {
        const team = ids.map(g.agent).filter(Boolean);
        let p = team.reduce((sum, a) => sum + g.agentPower(a, m), 0) * (1 + g.lab());
        if (m.final && new Set(team.map((a) => a.spec)).size === 4) p *= F.allFour;
        return p;
    };

    // Chance an agent's cover is blown on this mission (doubled if it fails).
    g.blown = (a, m) => (m.final ? 0 : Math.max(R.blownMin, T.danger[m.tier] / 100 - R.coverStep * a.cover));
    g.captureChance = (a, m) => (m.final ? 0 : Math.min(0.9, g.blown(a, m) * R.blownFailMult));

    g.need = (m) => (m.final ? F.need : T.need[m.tier]);
    g.slots = (m) => (m.final ? F.team : T.slots[m.tier]);

    g.chance = function (m, ids, boosts) {
        if (!ids.length) return 0;
        const pct = 100 * g.teamPower(m, ids) / g.need(m) + (boosts || 0) * R.boost;
        return NJ.clamp(Math.round(pct), 0, 100);
    };

    g.finalChecks = function () {
        const s = g.s;
        const veterans = s.agents.filter((a) => a.level >= F.minLevel && a.status !== 'captured').length;
        return [
            { label: 'Drive the Syndicate out of all six regions', ok: g.freed() === 6, note: g.freed() + ' of 6' },
            { label: NJ.money(F.funds) + ' to fund the raid', ok: s.funds >= F.funds, note: NJ.money(s.funds) },
            { label: NJ.int(F.intel) + ' intel on the atoll\'s defences', ok: s.intel >= F.intel, note: NJ.int(s.intel) },
            { label: F.team + ' agents of level ' + F.minLevel + ' or higher', ok: veterans >= F.team, note: veterans + ' of ' + F.team },
        ];
    };

    // Why this team can't go, or null if it can.
    g.whyNot = function (m, ids, boosts) {
        const s = g.s;
        if (!m || !(m.final ? s.missions.some((x) => x.final) : g.mission(m.id))) return 'This mission is no longer open';
        if (!ids.length) return 'Choose agents for the team';
        if (ids.length > g.slots(m)) return 'Too many agents (' + g.slots(m) + ' at most)';
        const team = ids.map(g.agent);
        if (team.some((a) => !a || a.status !== 'idle')) return 'An agent on this team is busy';
        if (m.req && !team.some((a) => a.spec === m.skill)) return 'Needs a ' + NJ.SKILL[m.skill].name + ' specialist';
        const intel = (boosts || 0) * g.boostCost(m);
        if (m.final) {
            if (g.freed() < 6) return 'The Syndicate still holds a region';
            if (ids.length < F.team) return 'Needs a team of ' + F.team;
            if (team.some((a) => a.level < F.minLevel)) return 'Every agent must be level ' + F.minLevel + ' or higher';
            if (s.funds < F.funds) return 'Needs ' + NJ.money(F.funds);
            if (s.intel < F.intel + intel) return 'Needs ' + NJ.int(F.intel + intel) + ' intel';
        } else if (s.intel < intel) {
            return 'Not enough intel for the boost';
        }
        return null;
    };

    // ---------------------------------------------------------------- actions

    g.dispatch = function (missionId, ids, boosts) {
        const s = g.s;
        boosts = NJ.clamp(boosts || 0, 0, R.maxBoosts);
        const m = missionId === 'final' ? s.missions.find((x) => x.final) : g.mission(missionId);
        const why = g.whyNot(m, ids, boosts);
        if (why) return why;
        const chance = g.chance(m, ids, boosts);
        s.intel -= boosts * g.boostCost(m);
        if (m.final) { s.funds -= F.funds; s.intel -= F.intel; }
        s.missions.splice(s.missions.indexOf(m), 1);
        const op = { id: s.nextId++, m, agents: ids.slice(), chance, boosts, start: s.t, end: s.t + m.dur };
        s.ops.push(op);
        for (const id of ids) {
            const a = g.agent(id);
            a.status = 'away'; a.op = op.id; a.city = m.city;
        }
        const names = ids.map((id) => g.agent(id).name.split(' ')[0]).join(', ');
        log('dispatch', names + ' set off for ' + g.place(m.city).name + ': ' + m.title + ' (' + chance + '%).');
        event('dispatch', m.title);
        return null;
    };

    g.train = function (agentId, what) {
        const a = g.agent(agentId);
        if (!a || a.pts <= 0 || (what !== 'skill' && what !== 'cover')) return false;
        a.pts--;
        a[what]++;
        return true;
    };

    g.hire = function (index) {
        const s = g.s;
        const r = s.recruits[index];
        if (!r) return 'No such recruit';
        if (s.agents.length >= g.capacity()) return 'No room: expand the safehouses';
        const cost = g.hireCost(r);
        if (s.funds < cost) return 'Not enough money';
        s.funds -= cost;
        s.hired++;
        s.agents.push(makeAgent(r.level, r.spec, r.name));
        s.recruits.splice(index, 1);
        s.recruits.push(makeRecruit());
        log('hire', r.name + ' (' + NJ.SKILL[r.spec].name + ') joins the network.');
        return null;
    };

    g.dismiss = function (agentId) {
        const s = g.s;
        const a = g.agent(agentId);
        if (!a || a.status !== 'idle') return false;
        s.agents.splice(s.agents.indexOf(a), 1);
        log('info', a.name + ' retires from the network.');
        return true;
    };

    g.upgrade = function (kind) {
        const s = g.s;
        const u = NJ.UPGRADES[kind];
        const lvl = s.upgrades[kind];
        if (!u || lvl >= u.costs.length) return 'Fully upgraded';
        if (s.funds < u.costs[lvl]) return 'Not enough money';
        s.funds -= u.costs[lvl];
        s.upgrades[kind]++;
        log('upgrade', u.name + ' upgraded: ' + u.fmt(u.values[lvl + 1]) + '.');
        return null;
    };

    g.setSpeed = function (v) { g.s.speed = v; };

    // ---------------------------------------------------------------- time

    g.update = function (realDt) {
        if (g.blocked || !g.s) return;
        g.advance(Math.min(realDt, 0.5) * g.s.speed);
    };

    g.advance = function (sec) {
        while (sec > 1e-9) {
            const d = Math.min(sec, 1);
            sec -= d;
            step(d);
        }
    };

    function step(d) {
        const s = g.s;
        s.t += d;
        const pay = g.income() * d;
        s.funds += pay;
        s.stats.earned += pay;

        for (const op of s.ops.filter((o) => o.end <= s.t)) resolve(op);

        for (const a of s.agents.slice()) {
            if ((a.status === 'hurt' || a.status === 'low') && a.until <= s.t) {
                log('info', a.name + (a.status === 'hurt' ? ' is fit for duty again.' : ' is back in action.'));
                a.status = 'idle';
            } else if (a.status === 'captured' && a.until <= s.t && !s.ops.some((o) => o.m.rescue === a.id)) {
                s.agents.splice(s.agents.indexOf(a), 1);
                s.stats.lost++;
                log('lost', a.name + ' was never heard from again.');
                event('bad', a.name + ' is lost');
            }
        }

        s.missions = s.missions.filter((m) => m.expires > s.t);

        if (s.t >= s.spawnAt) {
            s.spawnAt = s.t + R.spawnEvery;
            const open = s.missions.filter((m) => !m.rescue && !m.final).length;
            if (open < openTarget()) spawnMission();
        }

        if (s.t >= s.recruitAt) {
            s.recruitAt = s.t + R.recruitEvery;
            s.recruits.shift();
            s.recruits.push(makeRecruit());
        }

        if (g.freed() === 6 && !s.won && !s.missions.some((m) => m.final) && !s.ops.some((o) => o.m.final)) {
            s.missions.push(finalMission());
            if (!s.finalShown) {
                s.finalShown = true;
                log('final', 'The trail leads to Meridian Atoll, the Syndicate\'s hidden base. Operation Daybreak can begin.');
                event('final', 'Meridian Atoll located');
            }
        }
    }

    function giveXp(a, xp) {
        if (a.level >= NJ.MAX_LEVEL) return;
        a.xp += xp;
        while (a.level < NJ.MAX_LEVEL && a.xp >= NJ.xpNeed(a.level)) {
            a.xp -= NJ.xpNeed(a.level);
            a.level++;
            a.pts++;
            log('level', a.name + ' is promoted to level ' + a.level + ' (' + NJ.rank(a.level) + ').');
            event('level', a.name + ' reached level ' + a.level);
        }
        if (a.level >= NJ.MAX_LEVEL) a.xp = 0;
    }

    function resolve(op) {
        const s = g.s;
        const m = op.m;
        s.ops.splice(s.ops.indexOf(op), 1);
        s.stats.ops++;
        const team = op.agents.map(g.agent).filter(Boolean);
        const where = g.place(m.city).name;
        const success = rng() * 100 < op.chance;

        if (success) {
            s.stats.wins++;
            s.funds += m.funds;
            s.intel += m.intel;
            s.stats.earned += m.funds;
            const blown = [];
            for (const a of team) {
                a.status = 'idle'; a.op = null; a.runs++; a.wins++;
                if (!m.final && rng() < g.blown(a, m)) {
                    a.status = 'low';
                    a.until = s.t + R.lieLow;
                    blown.push(a);
                }
            }
            const gains = [m.funds ? NJ.money(m.funds) : '', m.intel ? m.intel + ' intel' : ''].filter(Boolean).join(', ');
            log('win', 'Success in ' + where + ': ' + m.title + '.' + (gains ? ' ' + gains + '.' : ''));
            event('win', m.title + (gains ? ': ' + gains : ''));
            if (blown.length) {
                log('blown', blown.map((a) => a.name).join(' and ') + (blown.length > 1 ? ' were' : ' was') + ' spotted in ' + where + ' and must lie low for a while.');
                event('blown', blown.map((a) => a.name.split(' ')[0]).join(', ') + ' blown: lying low');
            }
            for (const a of team) giveXp(a, m.xp);

            if (m.rescue) {
                const who = g.agent(m.rescue);
                if (who && who.status === 'captured') {
                    who.status = 'idle'; who.op = null;
                    s.stats.rescued++;
                    log('win', who.name + ' is back with the network.');
                }
            }
            if (m.final) {
                s.won = s.t;
                log('final', 'Operation Daybreak succeeds. Meridian Atoll falls and the Syndicate is finished.');
                event('won', 'Operation Daybreak succeeded');
                return;
            }
            const region = NJ.CITY[m.city].region;
            if (s.influence[region] > 0) {
                s.influence[region] = Math.max(0, s.influence[region] - T.sway[m.tier]);
                if (s.influence[region] === 0) {
                    log('freed', 'The Syndicate is driven out of ' + NJ.REGION[region].name + '. It now pays the network a stipend.');
                    event('freed', NJ.REGION[region].name + ' is free');
                }
            }
            return;
        }

        s.stats.fails++;
        const caught = [];
        for (const a of team) {
            a.op = null; a.runs++;
            if (rng() < g.captureChance(a, m)) {
                a.status = 'captured';
                a.until = s.t + R.rescueWindow;
                a.city = m.city;
                caught.push(a);
            } else {
                a.status = 'hurt';
                a.until = s.t + R.hurtTime * g.medic();
            }
        }
        log('fail', 'Failure in ' + where + ': ' + m.title + '.' + (caught.length ? ' Captured: ' + caught.map((a) => a.name).join(', ') + '.' : ''));
        event('fail', m.title + ' failed' + (caught.length ? ', ' + caught.length + ' captured' : ''));
        for (const a of team) giveXp(a, Math.round(m.xp / 3));
        for (const a of caught) { s.stats.captured++; spawnRescue(a); }

        // A failed rescue can be tried again while there's time.
        if (m.rescue) {
            const who = g.agent(m.rescue);
            if (who && who.status === 'captured' && who.until > s.t + 30) spawnRescue(who);
        }
        if (m.final) {
            log('final', 'Operation Daybreak fails. The team limps home; the money and intel are spent. The atoll is still there.');
        }
    }
})(window.NJ);
