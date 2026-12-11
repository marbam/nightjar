// Smoke test: drives the real game in headless Chrome and saves screenshots to tests/shots/.
// Run with `npm test`. Uses ?seed=1 so the run is repeatable.
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const out = (n) => path.join(__dirname, 'shots', n + '.png');
const indexUrl = require('url').pathToFileURL(path.join(__dirname, '..', 'index.html')).href + '?seed=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(ok, label, detail) {
    console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail !== undefined ? ' (' + detail + ')' : ''));
    if (!ok) failures++;
}

(async () => {
    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
    const browser = await puppeteer.launch({
        executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
        headless: true,
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(indexUrl);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => window.NJ && NJ.ready);
    await sleep(300);
    await page.screenshot({ path: out('01-intro') });

    const run = (fn, arg) => page.evaluate(fn, arg);
    // Click where an element is, like a real mouse (the panel redraws often, so handles go stale).
    async function tap(sel) {
        const xy = await run((q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, sel);
        if (!xy) throw new Error('nothing to click: ' + sel);
        await page.mouse.click(xy[0], xy[1]);
    }


    // Begin.
    await tap('[data-act="fresh"]');
    await sleep(400);
    const start = await run(() => ({ agents: NJ.game.s.agents.length, missions: NJ.game.s.missions.length, funds: NJ.game.s.funds, blocked: NJ.game.blocked }));
    check(start.agents === 3 && start.missions === 4 && !start.blocked, 'a new game starts with 3 agents and 4 missions', JSON.stringify(start));
    await page.screenshot({ path: out('02-start') });

    // Click the first mission on the map: the planner opens with a suggested team.
    const pin = await run(() => {
        const m = NJ.game.s.missions[0];
        const b = document.getElementById('map').getBoundingClientRect();
        const [x, y] = NJ.render.xy(NJ.game.place(m.city));
        return { id: m.id, x: b.left + x, y: b.top + y };
    });
    await page.mouse.click(pin.x, pin.y);
    await sleep(300);
    const plan = await run(() => ({ plan: NJ.ui.plan, html: document.getElementById('panel').textContent }));
    check(plan.plan && plan.plan.id === pin.id && plan.plan.team.length > 0, 'clicking a mission pin opens the planner with a team', plan.plan && plan.plan.team.join(','));
    await page.screenshot({ path: out('03-planner') });

    // Chance responds to the team.
    const chances = await run(() => {
        const m = NJ.game.mission(NJ.ui.plan.id);
        const ids = NJ.game.s.agents.map((a) => a.id);
        return { one: NJ.game.chance(m, ids.slice(0, 1), 0), two: NJ.game.chance(m, ids.slice(0, 2), 0), boosted: NJ.game.chance(m, ids.slice(0, 1), 1) };
    });
    check(chances.two > chances.one && chances.boosted === Math.min(100, chances.one + 15), 'more agents and intel boosts raise the chance', JSON.stringify(chances));

    // Dispatch.
    await tap('[data-act="go"]');
    await sleep(200);
    const sent = await run(() => ({ ops: NJ.game.s.ops.length, away: NJ.game.s.agents.filter((a) => a.status === 'away').length, open: !!NJ.game.mission(NJ.game.s.ops[0] && NJ.game.s.ops[0].m.id) }));
    check(sent.ops === 1 && sent.away > 0 && !sent.open, 'Dispatch sends the team and takes the mission off the board', JSON.stringify(sent));

    // Real time passes.
    await run(() => NJ.game.setSpeed(10));
    const t0 = await run(() => NJ.game.s.t);
    await sleep(1500);
    const t1 = await run(() => NJ.game.s.t);
    check(t1 - t0 > 8, 'the clock runs in real time (10× here)', (t1 - t0).toFixed(1) + ' s');
    await page.screenshot({ path: out('04-under-way') });

    // Busy agents can't be sent again.
    const busy = await run(() => {
        const op = NJ.game.s.ops[0];
        const m = NJ.game.s.missions[0];
        return NJ.game.whyNot(m, [op.agents[0]], 0);
    });
    check(!!busy, 'an agent already on a mission cannot be sent again', busy);

    // Resolve: rewards or consequences, and XP either way.
    const result = await run(() => {
        const g = NJ.game, s = g.s;
        g.setSpeed(1);
        const op = s.ops[0];
        const before = { funds: s.funds, intel: s.intel, xp: op.agents.map((id) => g.agent(id).xp) };
        g.advance(op.end - s.t + 0.5);
        const team = op.agents.map(g.agent);
        return { ops: s.ops.length, wins: s.stats.wins, fails: s.stats.fails, funds: s.funds - before.funds, intel: s.intel - before.intel, xp: team.map((a) => a.xp + (a.level - 1) * 1000), statuses: team.map((a) => a.status) };
    });
    check(result.ops === 0 && result.wins + result.fails === 1, 'the operation finishes when its clock runs out', JSON.stringify(result));
    check(result.xp.every((x) => x > 0), 'agents gain experience');

    // Success pays and weakens the Syndicate.
    const NJ_SWAY3 = await run(() => NJ.TIER.sway[3]);
    const win = await run(() => {
        const g = NJ.game, s = g.s;
        s.agents.forEach((a) => { a.status = 'idle'; });
        const m = g.spawnMission(3);
        const region = NJ.CITY[m.city].region;
        const inf0 = s.influence[region], funds0 = s.funds, intel0 = s.intel;
        const ids = NJ.ui.bestTeam(m);
        m.req = false;
        g.dispatch(m.id, ids, 0);
        s.ops[s.ops.length - 1].chance = 100;
        g.advance(m.dur + 1);
        return { inf: inf0 - s.influence[region], funds: s.funds - funds0, intel: s.intel - intel0, mfunds: m.funds, mintel: m.intel };
    });
    check(win.inf === NJ_SWAY3 && win.funds >= win.mfunds && win.intel >= win.mintel, 'success pays out and weakens the Syndicate in that region', JSON.stringify(win));

    // Cover: blown agents lie low after a success; Cover lowers the risk.
    const cover = await run(() => {
        const g = NJ.game, s = g.s;
        s.agents.forEach((a) => { a.status = 'idle'; });
        const m = g.spawnMission(5);
        m.req = false;
        const a = s.agents[0];
        a.cover = 0;
        const r0 = g.blown(a, m);
        a.cover = 3;
        const r3 = g.blown(a, m);
        a.cover = 0;
        const saved = g.blown;
        g.blown = () => 1;
        g.dispatch(m.id, [a.id], 0);
        s.ops[s.ops.length - 1].chance = 100;
        g.advance(m.dur + 1);
        g.blown = saved;
        const after = a.status;
        g.advance(NJ.RULES.lieLow + 1);
        return { r0, r3, after, later: a.status, fail: g.captureChance(a, m) };
    });
    check(cover.r0 === 0.34 && Math.abs(cover.r3 - 0.19) < 1e-9 && Math.abs(cover.fail - 0.68) < 1e-9, 'Cover lowers the danger of a mission, which doubles on failure', JSON.stringify(cover));
    check(cover.after === 'low' && cover.later === 'idle', 'a blown agent lies low after a success, then comes back');

    // Levelling and promotion points.
    const lvl = await run(() => {
        const g = NJ.game;
        const a = g.s.agents[0];
        a.xp = 0; a.level = 1; a.pts = 0;
        const m = { tier: 1, xp: 30 * 3 + 85 + 10 };
        a.xp += 0;
        // Feed XP the way a mission does.
        g.s.ops.push({ id: 999, m: { ...g.s.missions[0], xp: NJ.xpNeed(1) + NJ.xpNeed(2) + 5, id: 998 }, agents: [a.id], chance: 100, start: g.s.t, end: g.s.t });
        a.status = 'away';
        g.advance(0.5);
        const lv = a.level, pts = a.pts;
        const ok = g.train(a.id, 'skill') && g.train(a.id, 'cover');
        return { lv, pts, skill: a.skill, cover: a.cover, left: a.pts, ok };
    });
    check(lvl.lv === 3 && lvl.pts === 2, 'enough XP promotes an agent and gives promotion points', JSON.stringify(lvl));
    check(lvl.ok && lvl.skill === 1 && lvl.cover === 1 && lvl.left === 0, 'points can go into Skill or Cover');
    await tap('[data-act="tab"][data-arg="agents"]');
    await sleep(300);
    await page.screenshot({ path: out('05-agents') });

    // Hiring, capacity and upgrades.
    const hire = await run(() => {
        const g = NJ.game, s = g.s;
        s.funds = 100000;
        const n0 = s.agents.length;
        const first = g.hire(0);
        const second = g.hire(0); // capacity is 4
        const up = g.upgrade('safehouse');
        const third = g.hire(0);
        const lab = g.upgrade('lab'), med = g.upgrade('medic');
        return { n0, n: s.agents.length, first, second, up, third, cap: g.capacity(), lab: g.lab(), medic: g.medic() };
    });
    check(hire.first === null && hire.n === hire.n0 + 2, 'hiring recruits adds agents', JSON.stringify(hire));
    check(!!hire.second && hire.up === null && hire.third === null && hire.cap === 6, 'the safehouses cap the roster until upgraded');
    check(hire.lab === 0.1 && hire.medic === 0.55, 'gadget lab and field hospital upgrade');

    // Failure: capture, rescue mission, rescue.
    const caught = await run(() => {
        const g = NJ.game, s = g.s;
        s.agents.forEach((a) => { a.status = 'idle'; a.cover = 0; });
        const saved = g.captureChance;
        g.captureChance = () => 1;
        const m = g.spawnMission(2);
        const a = s.agents[1];
        g.dispatch(m.id, [a.id], 0);
        s.ops[s.ops.length - 1].chance = 0;
        g.advance(m.dur + 1);
        g.captureChance = saved;
        const rescue = s.missions.find((x) => x.rescue === a.id);
        return { status: a.status, rescue: rescue && rescue.title, id: a.id, rid: rescue && rescue.id };
    });
    check(caught.status === 'captured' && caught.rescue, 'a failed mission can get an agent captured, and a rescue mission appears', JSON.stringify(caught));
    await tap('[data-act="tab"][data-arg="missions"]');
    await sleep(300);
    await page.screenshot({ path: out('06-rescue') });
    const rescued = await run((c) => {
        const g = NJ.game, s = g.s;
        const m = g.mission(c.rid);
        const ids = g.idle().slice(0, 2).map((a) => a.id);
        const why = g.dispatch(m.id, ids, 0);
        s.ops[s.ops.length - 1].chance = 100;
        g.advance(m.dur + 1);
        return { why, status: g.agent(c.id).status };
    }, caught);
    check(rescued.status === 'idle', 'a successful rescue brings the agent home', JSON.stringify(rescued));

    // Left too long, a captured agent is lost.
    const lost = await run(() => {
        const g = NJ.game, s = g.s;
        s.agents.forEach((a) => { if (a.status !== 'away') a.status = 'idle'; });
        const saved = g.captureChance;
        g.captureChance = () => 1;
        const m = g.spawnMission(1);
        const a = g.idle()[0];
        g.dispatch(m.id, [a.id], 0);
        s.ops[s.ops.length - 1].chance = 0;
        g.advance(m.dur + 1);
        g.captureChance = saved;
        g.advance(NJ.RULES.rescueWindow + 5);
        return { gone: !g.agent(a.id), lost: s.stats.lost, rescueLeft: s.missions.some((x) => x.rescue === a.id) };
    });
    check(lost.gone && lost.lost === 1 && !lost.rescueLeft, 'an agent not rescued in time is lost', JSON.stringify(lost));

    // Missions expire and new ones arrive.
    const flow = await run(() => {
        const g = NJ.game, s = g.s;
        const ids0 = new Set(s.missions.map((m) => m.id));
        g.advance(1200);
        const fresh = s.missions.filter((m) => !ids0.has(m.id)).length;
        const stale = s.missions.filter((m) => ids0.has(m.id)).length;
        const cities = s.missions.map((m) => m.city);
        return { fresh, stale, open: s.missions.length, dupes: cities.length - new Set(cities).size };
    });
    check(flow.fresh > 0 && flow.stale === 0 && flow.dupes === 0, 'old missions expire, new ones arrive, one per city', JSON.stringify(flow));

    // A bot plays a whole game from scratch to check it can be won, and roughly how long it takes.
    const bot = await run(() => {
        const g = NJ.game;
        g.newGame();
        const s = g.s;
        let guard = 0, finalTries = 0;
        const milestones = {};
        while (!s.won && s.t < 40 * 3600 && guard++ < 200000) {
            // Spend points (mostly Skill), hire, upgrade.
            for (const a of s.agents) while (a.pts > 0) g.train(a.id, a.cover < 3 ? 'cover' : 'skill');
            const order = ['safehouse', 'lab', 'medic'];
            for (const k of order) { const u = NJ.UPGRADES[k]; const l = s.upgrades[k]; if (l < u.costs.length && s.funds > u.costs[l] * 1.5) g.upgrade(k); }
            if (s.agents.length < g.capacity() && s.recruits.length) {
                const i = s.recruits.reduce((bi, r, j) => (r.level > s.recruits[bi].level ? j : bi), 0);
                if (s.funds > g.hireCost(s.recruits[i]) * 1.5) g.hire(i);
            }
            // Final when ready; otherwise rescues first, then the best-paying missions with a good chance.
            const fm = s.missions.find((m) => m.final);
            if (fm) {
                if (!milestones.final) milestones.final = Math.round(s.t / 60);
                const team = NJ.ui.bestTeam(fm);
                const boosts = s.intel >= NJ.FINAL.intel + 200 ? 2 : 0;
                if (!g.whyNot(fm, team, boosts) && g.chance(fm, team, boosts) >= 80) { g.dispatch('final', team, boosts); finalTries++; }
            }
            const ms = s.missions.filter((m) => !m.final).sort((a, b) => (b.rescue ? 1 : 0) - (a.rescue ? 1 : 0) || b.tier - a.tier);
            for (const m of ms) {
                if (fm && s.agents.filter((a) => a.level >= NJ.FINAL.minLevel && a.status === 'idle').length <= NJ.FINAL.team && s.funds >= NJ.FINAL.funds && !m.rescue) break;
                const team = NJ.ui.bestTeam(m);
                if (!team.length) break;
                const boosts = s.intel > 400 ? 1 : 0;
                if (g.chance(m, team, boosts) >= (s.ops.length ? 70 : 55) && !g.whyNot(m, team, boosts)) g.dispatch(m.id, team, boosts);
            }
            if (g.freed() >= 3 && !milestones.three) milestones.three = Math.round(s.t / 60);
            if (g.freed() === 6 && !milestones.six) milestones.six = Math.round(s.t / 60);
            g.advance(2);
        }
        return { won: !!s.won, minutes: Math.round(s.t / 60), milestones, finalTries, stats: s.stats, agents: s.agents.map((a) => a.level).join(','), funds: Math.round(s.funds), intel: s.intel };
    });
    check(bot.won, 'a simple bot can win the game', JSON.stringify(bot));
    console.log('     bot won after ' + bot.minutes + ' game minutes (at 1x that is real minutes)');
    await tap('[data-act="tab"][data-arg="hq"]');
    await sleep(300);
    await page.screenshot({ path: out('07-victory') });
    await run(() => { document.querySelector('[data-act="close"]') && document.querySelector('[data-act="close"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); });
    await sleep(200);
    await page.screenshot({ path: out('08-hq') });

    // The final mission planner, on a staged state.
    await run(() => {
        const g = NJ.game;
        g.newGame();
        const s = g.s;
        for (const r of NJ.REGIONS) s.influence[r.id] = 0;
        s.funds = 150000; s.intel = 1000; s.upgrades.safehouse = 2;
        for (let i = 0; i < 5; i++) { s.recruits[0].level = 7; g.hire(0); }
        s.agents.forEach((a, i) => { a.level = 8 + (i % 3); a.skill = a.level - 3; });
        g.advance(1);
        NJ.ui.selectMission('final');
        NJ.ui.refresh(true);
    });
    await sleep(300);
    const fin = await run(() => {
        const fm = NJ.game.s.missions.find((m) => m.final);
        return { open: !!fm, team: NJ.ui.plan.team.length, why: NJ.game.whyNot(fm, NJ.ui.plan.team, 0), chance: NJ.game.chance(fm, NJ.ui.plan.team, 0) };
    });
    check(fin.open && fin.team === 6 && fin.why === null, 'Operation Daybreak opens once every region is free, with a team of six', JSON.stringify(fin));
    await page.screenshot({ path: out('09-daybreak') });

    // Save, then reload ten minutes "later": time passes while away.
    const before = await run(() => { NJ.game.save(); const s = NJ.store.get('nightjar.save'); s.savedAt -= 600000; NJ.store.set('nightjar.save', s); return NJ.game.s.t; });
    await run(() => { window.onbeforeunload = null; });
    await page.evaluate(() => { NJ.game.blocked = true; NJ.game.s = null; });
    await page.reload();
    await page.waitForFunction(() => window.NJ && NJ.ready);
    await sleep(300);
    const after = await run(() => ({ t: NJ.game.s.t, away: !!NJ.game.away }));
    check(after.t - before > 590 && after.t - before < 620, 'the game is saved, and time passes while it is closed', (after.t - before).toFixed(0) + ' s');
    await page.screenshot({ path: out('10-welcome-back') });
    await tap('[data-act="begin"]');
    await tap('[data-act="tab"][data-arg="log"]');
    await sleep(300);
    await page.screenshot({ path: out('11-log') });

    // Smaller window.
    await page.setViewport({ width: 1280, height: 720 });
    await sleep(400);
    await tap('[data-act="tab"][data-arg="missions"]');
    await sleep(300);
    await page.screenshot({ path: out('12-small') });
    const fits = await run(() => { const p = document.getElementById('panel'); return p.scrollWidth <= p.clientWidth + 1; });
    check(fits, 'the side panel fits on a small screen');

    check(errors.length === 0, 'no errors in the page', errors.join(' | '));
    await browser.close();
    console.log(failures ? failures + ' FAILED' : 'All passed');
    process.exit(failures ? 1 : 0);
})();
