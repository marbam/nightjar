window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    // The four specialties. An agent has one; a mission wants one (and sometimes a second).
    NJ.SKILLS = [
        { id: 'stealth', name: 'Stealth', color: '#b197fc' },
        { id: 'combat', name: 'Combat', color: '#ff7b72' },
        { id: 'tech', name: 'Tech', color: '#4fc3f7' },
        { id: 'charm', name: 'Charm', color: '#ffc857' },
    ];
    NJ.SKILL = Object.fromEntries(NJ.SKILLS.map((s) => [s.id, s]));

    NJ.REGIONS = [
        { id: 'weu', name: 'Western Europe' },
        { id: 'east', name: 'Eastern Bloc' },
        { id: 'afme', name: 'Africa & Middle East' },
        { id: 'asia', name: 'Asia & Pacific' },
        { id: 'nam', name: 'North America' },
        { id: 'sam', name: 'South America' },
    ];
    NJ.REGION = Object.fromEntries(NJ.REGIONS.map((r) => [r.id, r]));

    // label: which side of the dot the name goes (l, r, t, b).
    NJ.CITIES = [
        { id: 'lisbon', name: 'Lisbon', region: 'weu', lon: -9.1, lat: 38.7, label: 'l', hq: true },
        { id: 'london', name: 'London', region: 'weu', lon: -0.1, lat: 51.5, label: 'l' },
        { id: 'geneva', name: 'Geneva', region: 'weu', lon: 6.1, lat: 46.2, label: 'l' },
        { id: 'rome', name: 'Rome', region: 'weu', lon: 12.5, lat: 41.9, label: 'b' },
        { id: 'berlin', name: 'Berlin', region: 'east', lon: 13.4, lat: 52.5, label: 'r' },
        { id: 'leningrad', name: 'Leningrad', region: 'east', lon: 30.3, lat: 59.9, label: 'r' },
        { id: 'moscow', name: 'Moscow', region: 'east', lon: 37.6, lat: 55.8, label: 'r' },
        { id: 'kiev', name: 'Kiev', region: 'east', lon: 30.5, lat: 50.4, label: 'r' },
        { id: 'istanbul', name: 'Istanbul', region: 'afme', lon: 29.0, lat: 41.0, label: 'r' },
        { id: 'cairo', name: 'Cairo', region: 'afme', lon: 31.2, lat: 30.0, label: 'r' },
        { id: 'casablanca', name: 'Casablanca', region: 'afme', lon: -7.6, lat: 33.6, label: 'l' },
        { id: 'capetown', name: 'Cape Town', region: 'afme', lon: 18.4, lat: -33.9, label: 'l' },
        { id: 'bombay', name: 'Bombay', region: 'asia', lon: 72.8, lat: 19.0, label: 'l' },
        { id: 'hongkong', name: 'Hong Kong', region: 'asia', lon: 114.2, lat: 22.3, label: 'b' },
        { id: 'tokyo', name: 'Tokyo', region: 'asia', lon: 139.7, lat: 35.7, label: 'r' },
        { id: 'sydney', name: 'Sydney', region: 'asia', lon: 151.2, lat: -33.9, label: 'b' },
        { id: 'newyork', name: 'New York', region: 'nam', lon: -74.0, lat: 40.7, label: 'r' },
        { id: 'losangeles', name: 'Los Angeles', region: 'nam', lon: -118.2, lat: 34.0, label: 'r' },
        { id: 'havana', name: 'Havana', region: 'nam', lon: -82.4, lat: 23.1, label: 'r' },
        { id: 'mexico', name: 'Mexico City', region: 'nam', lon: -99.1, lat: 19.4, label: 'b' },
        { id: 'caracas', name: 'Caracas', region: 'sam', lon: -66.9, lat: 10.5, label: 'r' },
        { id: 'lima', name: 'Lima', region: 'sam', lon: -77.0, lat: -12.0, label: 'l' },
        { id: 'rio', name: 'Rio de Janeiro', region: 'sam', lon: -43.2, lat: -22.9, label: 'r' },
        { id: 'buenosaires', name: 'Buenos Aires', region: 'sam', lon: -58.4, lat: -34.6, label: 'b' },
    ];
    NJ.CITY = Object.fromEntries(NJ.CITIES.map((c) => [c.id, c]));
    NJ.HQ = NJ.CITY.lisbon;
    // The Syndicate's hidden base: a made-up island in the southern Indian Ocean.
    NJ.ATOLL = { id: 'atoll', name: 'Meridian Atoll', lon: 86, lat: -31 };

    // Mission titles by specialty. {p} is a place.
    NJ.TITLES = {
        stealth: [
            'Photograph the ledgers at the {p}', 'Plant a listening device in the {p}', 'Shadow a Syndicate courier',
            'Lift a codebook from the {p}', 'Swap the diplomatic pouch at the {p}', 'Watch who comes and goes at the {p}',
        ],
        combat: [
            'Extract a defector from the {p}', 'Ambush a Syndicate arms convoy', 'Raid the safehouse behind the {p}',
            'Guard a witness until the trial', 'Break an informant out of custody', 'Seize a shipment at the docks',
        ],
        tech: [
            'Crack the safe at the {p}', 'Tap the lines at the telephone exchange', 'Steal a prototype cipher machine',
            'Sabotage the transmitter on the {p} roof', 'Forge papers for a whole family', 'Decode the numbers station',
        ],
        charm: [
            'Turn a Syndicate banker', 'Win over the ambassador\'s secretary', 'Charm the guest list at the {p}',
            'Talk a smuggler into talking', 'Sell the Syndicate a false trail', 'Bluff your way into the {p}',
        ],
    };
    NJ.PLACES = ['embassy', 'casino', 'opera house', 'grand hotel', 'harbour warehouse', 'consulate', 'railway station', 'observatory', 'yacht club', 'night club'];

    NJ.FIRST = ['Anna', 'Viktor', 'Ines', 'Tomas', 'Margot', 'Felix', 'Yuki', 'Omar', 'Clara', 'Rafael', 'Ingrid', 'Dmitri', 'Leila', 'Hugo',
        'Sofia', 'Kenji', 'Amara', 'Pavel', 'Elena', 'Marcus', 'Nadia', 'Luca', 'Greta', 'Samir', 'Isabel', 'Oskar', 'Mei', 'Julian',
        'Zora', 'Henrik', 'Lucia', 'Ade', 'Vera', 'Mateo', 'Odette', 'Ravi', 'Freya', 'Teodor', 'Carmen', 'Ellis'];
    NJ.LAST = ['Varga', 'Moreau', 'Okafor', 'Lindqvist', 'Castell', 'Novak', 'Tanaka', 'Haddad', 'Brandt', 'Ferreira', 'Kowalski',
        'Delacroix', 'Rossi', 'Petrov', 'Mendez', 'Albrecht', 'Sato', 'Quinn', 'Marsh', 'Adeyemi', 'Hale', 'Sorensen', 'Vidal',
        'Kaur', 'Ivanova', 'Blackwood', 'Costa', 'Nakamura', 'Ward', 'Szabo', 'Laurent', 'Reyes', 'Fischer', 'Okoye', 'Hart'];

    // ---- Balance tables, indexed by mission tier 1..5. ----
    NJ.TIER = {
        need: [0, 3, 8, 18, 32, 50],          // team power for a 100% chance
        slots: [0, 2, 2, 3, 4, 5],          // most agents a mission takes
        dur: [0, 25, 40, 60, 85, 115],     // seconds (±15%)
        funds: [0, 350, 900, 2000, 4200, 8500],
        intel: [0, 6, 15, 32, 60, 110],
        xp: [0, 30, 60, 110, 180, 280],
        sway: [0, 8, 13, 19, 26, 34],       // Syndicate influence removed from the region on success
        boostCost: [0, 5, 10, 20, 35, 55],  // intel per +15% boost
        danger: [0, 10, 16, 22, 28, 34],    // % chance each agent's cover is blown, before Cover
    };
    NJ.MAX_LEVEL = 10;
    // XP to go from level L to L+1.
    NJ.xpNeed = (level) => Math.round(30 * Math.pow(level, 1.5));
    NJ.rank = (level) => (level >= 10 ? 'Spymaster' : level >= 7 ? 'Senior Agent' : level >= 5 ? 'Operative' : level >= 3 ? 'Field Agent' : 'Recruit');

    NJ.RULES = {
        startFunds: 1500,
        boost: 15,              // % per intel boost
        maxBoosts: 2,
        matchPrimary: 1.5,      // power multiplier for an agent whose specialty is the mission's
        matchSecondary: 1.2,
        coverStep: 0.05,        // each point of Cover takes this off the chance of being blown...
        blownMin: 0.02,         // ...down to this
        blownFailMult: 2,       // on a failed mission the risk is doubled, and blown means captured
        lieLow: 45,             // seconds a blown agent lies low after a successful mission
        hurtTime: 60,           // seconds an agent spends recovering after a failed mission
        rescueWindow: 360,      // seconds to rescue a captured agent before they're gone for good
        spawnEvery: 10,
        recruitEvery: 90,
        hireBase: 500,
        hireGrowth: 1.3,
        stipend: 1,             // $ per second from each region freed of the Syndicate
        offlineCap: 6 * 3600,   // most time that passes while the game is closed
    };

    NJ.UPGRADES = {
        safehouse: { name: 'Safehouses', desc: 'Room for more agents', values: [4, 6, 8, 10, 12], costs: [2000, 6000, 15000, 35000], fmt: (v) => v + ' agents' },
        lab: { name: 'Gadget lab', desc: 'Every team works better', values: [0, 0.1, 0.2, 0.3], costs: [3000, 12000, 40000], fmt: (v) => '+' + Math.round(v * 100) + '% team power' },
        medic: { name: 'Field hospital', desc: 'Faster recovery after a failure', values: [1, 0.55, 0.25], costs: [2500, 10000], fmt: (v) => NJ.span(NJ.RULES.hurtTime * v) + ' to recover' },
    };

    // Operation Daybreak: the raid on Meridian Atoll.
    NJ.FINAL = {
        funds: 100000,
        intel: 750,
        team: 6,
        minLevel: 8,
        need: 160,
        allFour: 1.25, // power bonus when the team covers all four specialties
        dur: 240,
        boostCost: 100,
    };
})(window.NJ);
