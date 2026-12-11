# CLAUDE.md

Guidance for Claude Code (and anyone else) working on this repo.

## Project

**Nightjar** is the owner's own real-time spy network game. It's inspired by the recruit-dispatch mini-game in Assassin's Creed: Brotherhood (world map, missions with requirements and a percentage chance, real-time countdowns, recruits gaining XP and levels), but it's an original game with its own theme, setting and names: a 1963 spy network in Lisbon against the fictional Meridian Syndicate. Don't use Assassin's Creed names, factions, characters or art. It runs locally on Windows by opening `index.html`, and is also hosted on GitHub Pages at https://marbam.github.io/nightjar/ (served from `main`, so pushing updates it). The player is an adult. There's a final mission (Operation Daybreak) that wins the game; play can carry on after it.

## Running and testing

- **Play:** double-click `index.html`. No server, build step or install.
- **Test:** `npm install` once, then `npm test`. This runs `tests/smoke.js` with puppeteer-core and the installed Chrome, using `?seed=1`. Besides the rules, a bot plays a whole game to victory and reports how long it took (about 40 game minutes); use it to check balance changes. Screenshots go to `tests/shots/` (gitignored). Look at them after visual changes.
- The panel redraws several times a second, so tests click by screen position (`tap()`), not with element handles.
- `package.json` exists only for dev tooling (tests and the map build). The game must keep working with no npm install.

## Architecture

Plain scripts loaded with `<script>` tags (no modules, so `file://` works), all on the global `NJ` namespace. `NJ.game` is exposed for the console and the test.

- `js/util.js`: seeded RNG, safe `localStorage`, Miller projection (`NJ.my`) and the view box, formatting.
- `js/mapdata.js`: **generated** by `tools/build-map.js` from Natural Earth 1:50m land. Don't edit by hand.
- `js/data.js`: specialties, regions, cities, mission titles, names, and every balance number (`NJ.TIER` per star rating, `NJ.RULES`, `NJ.UPGRADES`, `NJ.FINAL`).
- `js/game.js`: state, missions, success chance, dispatch, resolution (rewards, XP, capture, rescue, loss), hiring, upgrades, the final mission, save/load. Time is in game seconds (`s.t`); `advance(sec)` steps a second at a time so events happen in order. Offline time is caught up at load.
- `js/render.js`: the map. Sea and land are cached; influence haze, cities, mission pins, operation rings and routes from HQ are drawn each frame.
- `js/ui.js`: header, active operations, tabs (Missions/planner, Agents, HQ, Log), toasts, tooltip, intro and victory modals. Panels re-render from HTML strings only when they change, and actions fire on `pointerdown` so a redraw can't swallow a click.
- `js/sound.js`: Web Audio effects.

## Design decisions

- Real time at 1× by default, with 3× and 10× for the impatient. Time passes while the game is closed (capped at 6 hours, can be turned off).
- Missions are short (25 s to 2 min); the owner found longer ones meant playing at 10× all the time.
- Cover must matter on every mission, not only on failures (the owner found it useless when it only cut capture risk, since good play rarely fails). Each mission's danger is the chance an agent's cover is blown: after a success they lie low briefly, after a failure the risk doubles and blown means captured. Cover cuts the danger.
- Failure is costly but recoverable: captured agents get a 6-minute rescue window, and a failed rescue can be retried while time remains. The final mission never captures anyone.
- Early missions must be winnable by level-1 recruits; a bot once stalled forever when 1-star missions needed too much power.

## Git

Don't add a `Co-Authored-By` or other Claude attribution lines to commits.
