# Nightjar

A real-time spy network game in plain HTML and JavaScript. It's 1963. From a quiet office in Lisbon you run a network of agents against the Meridian Syndicate: send teams on missions around the world, watch the clocks run down, level your agents up, and finally raid the Syndicate's island base.

## Play

**Play online at [marbam.github.io/nightjar](https://marbam.github.io/nightjar/).**

Or double-click `index.html` to play locally. No server, build step or install. The game saves itself in the browser (localStorage), separately for the online and local copies, and time keeps passing while it's closed (up to 6 hours, can be switched off at HQ).

| Control | Action |
| --- | --- |
| Click a mission (map or list) | Plan it: pick a team and see the chance of success |
| Best team | Fill the team with the strongest free agents |
| 1 / 2 / 3 | Clock speed 1×, 3×, 10× |
| Esc | Close the planner |

## How it works

- **Missions** turn up in 24 cities across six regions, rated 1 to 5 stars. Each wants a specialty (Stealth, Combat, Tech or Charm), sometimes a second one, and some insist on at least one specialist. Unclaimed missions expire.
- **Chance of success** comes from the team's power: each agent's level plus Skill, ×1.5 if their specialty is the mission's main one (×1.2 for the second). Spend intel on a boost for +15% (up to twice).
- **Real time.** Missions take from about 25 seconds to 2 minutes. The panel at the top right counts every operation down.
- **Success** pays money and intel, gives each agent XP, and weakens the Syndicate in that region. Free a region and it pays the network a stipend.
- **Danger.** Every mission has a danger rating (10% for 1 star up to 34% for 5 stars): each agent's chance of having their cover blown. After a success, a blown agent lies low for 45 seconds. After a failure the risk doubles, and blown agents are **captured**; the rest come home hurt for a minute. A rescue mission appears for each captured agent; leave it longer than 6 minutes and they're gone for good.
- **Promotions.** Each level gives a point for **Skill** (more power on every mission) or **Cover** (5% off the danger per point, down to 2%). Skill wins missions; Cover keeps agents working and out of cells.
- **HQ** sells more safehouse room (4 up to 12 agents), a gadget lab (+10/20/30% team power) and a field hospital (faster recovery). New recruits turn up every few minutes.
- **Operation Daybreak**, the final mission, opens once all six regions are free. It costs $100,000 and 750 intel and needs six agents of level 8 or higher. A team that covers all four specialties gets +25%.

A test bot finishes a game in about 40 minutes at 1×.

## Tests

```
npm install
npm test
```

Runs a headless-Chrome smoke test (needs Chrome at the default path): planning and dispatching, the clock, rewards, levelling, hiring and upgrades, capture and rescue, missions expiring, a bot playing a whole game to victory, Operation Daybreak, and save/restore with time passing while away. Screenshots go to `tests/shots/`.

## Map data

Coastlines come from Natural Earth (public domain) via the `world-atlas` npm package. `npm run build-map` regenerates `js/mapdata.js`.
