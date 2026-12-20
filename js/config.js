// Balance and tuning. Every number the economy uses lives here so it can be tuned in one place.
// Rates are per real day. Times are in seconds. Costs: c = coins, l = lumber, s = stone, m = metal.

export const TW = 32; // tile width in world pixels
export const TH = 16; // tile height
export const MAP = 80; // map is MAP x MAP tiles
export const PLOT = 8; // land is sold in PLOT x PLOT chunks
export const START_PLOTS = [[4, 4], [4, 5], [5, 4], [5, 5]]; // the middle of the map
export const MAP_SHIFT = 16; // saves from the old 48-tile map move this far to stay in the middle

export const MIN = 60, HOUR = 3600, DAY = 86400;

export const TIERS = [
  { name: 'Hamlet', from: 1 },
  { name: 'Village', from: 10 },
  { name: 'Town', from: 15 },
  { name: 'Small city', from: 20 },
  { name: 'City', from: 30 },
];

export const levelNeed = (L) => 50 * L * L; // daily coin income needed for level L
export const levelFor = (best) => Math.max(1, Math.floor(Math.sqrt(best / 50)));
export const tierFor = (L) => { let t = TIERS[0]; for (const x of TIERS) if (L >= x.from) t = x; return t; };

// Build crews: how many constructions can run at once, by level.
export const crewsFor = (L) => 1 + [3, 8, 14, 20, 30].filter((x) => L >= x).length;

export const START = { c: 400, l: 50, s: 0, m: 0 };
export const BASE_STORAGE = 150; // per material
export const TILL_HOURS = 24; // shops hold this many hours of coins before they need collecting

// Happiness -> multiplier
export const happyMult = (h) => 0.6 + 0.8 * Math.max(0, Math.min(100, h)) / 100;

// Roads. bonus is added to the income multiplier of buildings touching that road.
export const ROADS = {
  footpath: { name: 'Footpath', level: 1, cost: { c: 2 }, bonus: 0 },
  lane: { name: 'Lane', level: 2, cost: { c: 10, l: 1 }, bonus: 0.05 },
  street: { name: 'Street', level: 10, cost: { c: 40, s: 2 }, bonus: 0.1 },
  avenue: { name: 'Avenue', level: 15, cost: { c: 150, m: 1 }, bonus: 0.2 },
};
// A road tile laid over the river becomes a small wooden bridge and costs this instead.
export const BRIDGE = { name: 'Bridge', cost: { c: 40, l: 5 } };
export const ROAD_ORDER = ['footpath', 'lane', 'street', 'avenue'];

// Stats per functional building (twins share their base's stats).
// res = residents housed, rent = coins/day from a full home, work = workers needed,
// coins = coins/day when fully staffed and supplied, make = materials/day, input = materials/day used,
// happy = [amount, radius], store = extra storage per material, req = buildings that must exist first.
export const STATS = {
  'town-hall': { cost: {}, time: 0, coins: 100, happy: [5, 3] },
  'brick-cottage': { cost: { c: 40, l: 10 }, time: 2 * MIN, res: 4, rent: 12 },
  'corner-grocer': { cost: { c: 80, l: 15 }, time: 5 * MIN, work: 2, coins: 90 },
  'lumber-mill': { cost: { c: 60 }, time: 3 * MIN, work: 2, make: { l: 240 }, happy: [-10, 2], smoke: true },
  'tea-shop': { cost: { c: 150, l: 30 }, time: 15 * MIN, work: 3, coins: 160, nextToDecor: 0.15 },
  'storehouse': { cost: { c: 120, l: 40 }, time: 20 * MIN, store: 300 },
  'dice-workshop': { cost: { c: 250, l: 50 }, time: 40 * MIN, work: 3, coins: 260, input: { l: 48 }, d20: true },
  'florist': { cost: { c: 300, l: 60 }, time: HOUR, work: 3, coins: 240, input: { l: 48 }, happy: [6, 2], req: ['lumber-mill'] },
  'thatched-cottage': { cost: { c: 120, l: 25 }, time: 20 * MIN, res: 6, rent: 25 },
  'fishing-pier': { cost: { c: 400, l: 80 }, time: 2 * HOUR, happy: [5, 2], game: 'fishing' },
  'bakery': { cost: { c: 600, l: 100 }, time: 3 * HOUR, happy: [8, 2], game: 'bakery', req: ['tea-shop'], smoke: true },
  // early income shops (added 2026-12-19 so the hamlet isn't all grocers and tea shops)
  'newsstand': { cost: { c: 30 }, time: 2 * MIN, work: 1, coins: 45 },
  'sweet-shop': { cost: { c: 100, l: 20 }, time: 8 * MIN, work: 2, coins: 120 },
  'barber-shop': { cost: { c: 180, l: 30 }, time: 15 * MIN, work: 2, coins: 150 },
  'pet-supply-shop': { cost: { c: 260, l: 50 }, time: 30 * MIN, work: 3, coins: 230 },
  'diner': { cost: { c: 400, l: 70 }, time: 50 * MIN, work: 3, coins: 300, smoke: true },
  'general-store': { cost: { c: 500, l: 80 }, time: 70 * MIN, work: 3, coins: 360, input: { l: 24 } },
  'toy-shop': { cost: { c: 600, l: 90 }, time: 90 * MIN, work: 3, coins: 400 },
  'pizzeria': { cost: { c: 700, l: 100 }, time: 2 * HOUR, work: 4, coins: 480, input: { l: 36 }, smoke: true },
  // early homes (added 2026-12-19)
  'log-cabin': { cost: { c: 60, l: 20 }, time: 6 * MIN, res: 5, rent: 16 },
  'garden-bungalow': { cost: { c: 90, l: 25 }, time: 12 * MIN, res: 5, rent: 20 },
  'semi-detached-houses': { cost: { c: 250, l: 50 }, time: 40 * MIN, res: 8, rent: 40 },
  'farmhouse': { cost: { c: 350, l: 70 }, time: 50 * MIN, res: 12, rent: 55 },

  'clapboard-duplex': { cost: { c: 400, l: 80 }, time: HOUR, res: 10, rent: 60 },
  'shop-top-flats': { cost: { c: 600, l: 80 }, time: 2 * HOUR, res: 6, rent: 30, work: 2, coins: 220, input: { l: 24 } },
  'stone-quarry': { cost: { c: 500, l: 100 }, time: 90 * MIN, work: 4, make: { s: 120 }, happy: [-10, 2] },
  'bookshop': { cost: { c: 800, l: 100, s: 20 }, time: 2 * HOUR, work: 3, coins: 450, input: { l: 48 } },
  'hobby-paint-shop': { cost: { c: 800, l: 100, s: 20 }, time: 2 * HOUR, work: 3, coins: 420, input: { l: 48 } },
  'bike-repair': { cost: { c: 900, l: 60, s: 40 }, time: 3 * HOUR, work: 3, coins: 480 },
  'ice-cream-parlour': { cost: { c: 1000, l: 80, s: 40 }, time: 3 * HOUR, work: 3, coins: 450, input: { s: 36 }, sunny: 0.5 },
  'laundromat': { cost: { c: 1200, l: 100, s: 50 }, time: 4 * HOUR, work: 3, coins: 520 },
  'community-garden': { cost: { c: 900, l: 60, s: 40 }, time: 2 * HOUR, happy: [12, 3], req: ['florist'] },
  'lucky-cat-casino': { cost: { c: 2000, l: 200, s: 60 }, time: 6 * HOUR, game: 'slots', happy: [4, 2] },
  'post-office': { cost: { c: 1200, l: 120, s: 40 }, time: 4 * HOUR, game: 'letter' },
  'weather-vane': { cost: { c: 600, l: 40, s: 20 }, time: 2 * HOUR, game: 'vane' },

  'row-houses': { cost: { c: 1500, l: 150, s: 80 }, time: 4 * HOUR, res: 16, rent: 150 },
  'family-diner': { cost: { c: 2500, l: 200, s: 100 }, time: 6 * HOUR, work: 4, coins: 900, input: { l: 72 }, smoke: true },
  'metal-foundry': { cost: { c: 3000, l: 300, s: 200 }, time: 8 * HOUR, work: 6, make: { m: 72 }, happy: [-10, 3], smoke: true },
  'board-game-cafe': { cost: { c: 3000, l: 200, s: 100 }, time: 6 * HOUR, work: 3, coins: 1000, input: { l: 72 }, evening: 0.3, req: ['dice-workshop'] },
  'model-train-shop': { cost: { c: 3500, l: 150, s: 100, m: 30 }, time: 8 * HOUR, work: 3, coins: 1100, input: { m: 24 }, req: ['hobby-paint-shop'] },
  'record-shop': { cost: { c: 3500, l: 150, s: 120, m: 30 }, time: 8 * HOUR, work: 3, coins: 1050, input: { m: 24 } },
  'pottery-studio': { cost: { c: 3200, l: 150, s: 150 }, time: 8 * HOUR, work: 3, coins: 1000, input: { s: 72 }, req: ['stone-quarry'], smoke: true },
  'pet-shop': { cost: { c: 4000, l: 200, s: 150, m: 20 }, time: 10 * HOUR, work: 3, coins: 1100, input: { l: 72 } },
  'big-storehouse': { cost: { c: 3000, l: 300, s: 200 }, time: 8 * HOUR, store: 1500, req: ['storehouse'] },
  'library': { cost: { c: 6000, l: 300, s: 300, m: 40 }, time: 12 * HOUR, happy: [18, 4], req: ['bookshop'] },
  'train-station': { cost: { c: 8000, l: 400, s: 300, m: 60 }, time: 16 * HOUR, game: 'train' },
  'observatory': { cost: { c: 7000, l: 300, s: 300, m: 80 }, time: 14 * HOUR, game: 'stars' },
  'claw-arcade': { cost: { c: 5000, l: 200, s: 150, m: 60 }, time: 10 * HOUR, game: 'claw' },

  'walk-up-apartments': { cost: { c: 8000, l: 300, s: 300, m: 150 }, time: 16 * HOUR, res: 40, rent: 500, req: ['metal-foundry'] },
  'warehouse-lofts': { cost: { c: 12000, l: 400, s: 400, m: 200 }, time: 20 * HOUR, res: 56, rent: 700 },
  'single-screen-cinema': { cost: { c: 14000, l: 300, s: 300, m: 200 }, time: 20 * HOUR, work: 8, coins: 3200, input: { m: 72 }, night: 0.4 },
  'hardware-store': { cost: { c: 9000, l: 250, s: 250, m: 100 }, time: 14 * HOUR, work: 5, coins: 2000, input: { l: 48, m: 24 }, discount: 0.1 },
  'antique-shop': { cost: { c: 12000, l: 300, s: 300, m: 100 }, time: 18 * HOUR, work: 4, coins: 2400, input: { l: 48 }, weeklyTube: 0.25 },
  '3d-printing-hub': { cost: { c: 10000, l: 200, s: 200, m: 200 }, time: 16 * HOUR, work: 4, make: { m: 96 }, happy: [-5, 2], req: ['metal-foundry', 'hobby-paint-shop'] },
  'bandstand-park': { cost: { c: 15000, l: 400, s: 400, m: 200 }, time: 24 * HOUR, happy: [20, 4] },
  'clock-tower': { cost: { c: 12000, l: 300, s: 400, m: 200 }, time: 20 * HOUR, game: 'chime', happy: [6, 3] },

  'brownstone-terrace': { cost: { c: 25000, l: 600, s: 600, m: 300 }, time: 30 * HOUR, res: 60, rent: 1200 },
  'market-hall': { cost: { c: 60000, l: 1000, s: 1000, m: 600 }, time: 60 * HOUR, work: 16, coins: 12000, input: { l: 96, s: 96, m: 96 } },
  'family-guesthouse': { cost: { c: 35000, l: 600, s: 600, m: 200 }, time: 36 * HOUR, work: 8, coins: 6000, input: { l: 48, s: 48 }, weekend: 0.3 },
  'little-theatre': { cost: { c: 45000, l: 600, s: 800, m: 400 }, time: 48 * HOUR, work: 8, coins: 6500, input: { m: 72 }, happy: [20, 4] },
  'maker-co-op': { cost: { c: 40000, l: 500, s: 500, m: 600 }, time: 48 * HOUR, work: 8, make: { m: 240, s: 96 }, happy: [-5, 2], req: ['3d-printing-hub'] },
  'city-hall': { cost: { c: 50000, l: 800, s: 800, m: 500 }, time: 48 * HOUR, coins: 2000, happy: [15, 5], upgradeOf: 'town-hall' },
  'lighthouse': { cost: { c: 30000, l: 500, s: 600, m: 400 }, time: 36 * HOUR, game: 'lighthouse', happy: [8, 3] },

  // Blueprint-only landmarks. Rare pulls, so each beats shop-bought decor for its price and most add a
  // perk: boost = [extra income share, reach] for every shop and home nearby (stacks up to +30%).
  // Retuned 2026-12-20 (Ryan: the Lantern Arch wasn't worth its cost). Listed costs are x3 coins, x1.5 materials.
  'lantern-arch': { cost: { c: 300, l: 30 }, time: 2 * HOUR, happy: [16, 4], boost: [0.1, 3] },
  'bonsai-garden': { cost: { c: 500, l: 40 }, time: 3 * HOUR, happy: [12, 3], grows: [2, 26] },
  'garden-pagoda': { cost: { c: 700, l: 60, s: 20 }, time: 4 * HOUR, happy: [20, 4], boost: [0.05, 4] },
  'greenhouse-conservatory': { cost: { c: 1000, l: 100, s: 40 }, time: 5 * HOUR, happy: [22, 4], input: { l: 24 }, boost: [0.1, 4] },
  'beetle-racing-track': { cost: { c: 800, l: 80 }, time: 5 * HOUR, coins: 450, work: 1, input: { l: 24 }, happy: [10, 3], weekend: 0.5 },
  'cat-cafe': { cost: { c: 4000, l: 200, s: 100 }, time: 14 * HOUR, work: 4, coins: 2400, input: { l: 24, s: 24 }, happy: [18, 3], req: ['pet-shop'] },
  'insectarium': { cost: { c: 6000, l: 200, s: 200, m: 80 }, time: 18 * HOUR, work: 4, coins: 2000, input: { s: 24, m: 24 }, happy: [24, 4], boost: [0.1, 4] },
  'model-railway-club': { cost: { c: 6000, l: 200, s: 200, m: 100 }, time: 18 * HOUR, work: 3, coins: 2200, input: { m: 24 }, happy: [20, 4], boost: [0.1, 4] },
  'treehouse-inn': { cost: { c: 5000, l: 400, s: 60 }, time: 18 * HOUR, work: 5, coins: 3600, input: { l: 48 }, happy: [12, 3], weekend: 0.3 },
  'model-city-museum': { cost: { c: 15000, l: 500, s: 500, m: 200 }, time: 48 * HOUR, happy: [35, 6], boost: [0.15, 6] },
  'giant-dice-tower': { cost: { c: 10000, l: 300, s: 300, m: 300 }, time: 40 * HOUR, happy: [20, 4], dailyRoll: true, boost: [0.1, 4] },
  'hot-air-balloon-dock': { cost: { c: 12000, l: 300, s: 200, m: 300 }, time: 44 * HOUR, happy: [16, 4], balloon: [25, 4], boost: [0.1, 4] },
};

// Pacing knobs: every building's listed cost and build time is multiplied by its tier's factor.
// Tune these first to speed up or slow down the whole game.
export const TIER_COST = { Hamlet: 1.2, Village: 3, Town: 4, 'Small city': 5, City: 6, Any: 3 };
export const TIER_MAT = { Hamlet: 1.2, Village: 1.5, Town: 1.8, 'Small city': 2, City: 2.2, Any: 1.5 };
export const TIER_TIME = { Hamlet: 1.5, Village: 2, Town: 2, 'Small city': 1.5, City: 1.2, Any: 1 };

// Decorations. Drawn in code for now (placeholders until PixelLab art is made).
// unlock: either a level or a building id that must exist.
export const DECOR = {
  'flower-pot': { name: 'Flower pot', cost: { c: 20 }, happy: [4, 1], level: 1 },
  'bench': { name: 'Bench', cost: { c: 30, l: 3 }, happy: [4, 1], level: 1 },
  'clover': { name: 'Clover patch', cost: { c: 10 }, happy: [3, 1], level: 1 },
  'oak-tree': { name: 'Oak tree', cost: { c: 50 }, happy: [6, 2], level: 1 },
  'stone-wall': { name: 'Low stone wall', cost: { c: 25 }, happy: [3, 1], level: 2 },
  'well': { name: 'Stone well', cost: { c: 150, l: 20 }, happy: [10, 2], level: 4 },
  'wood-fence': { name: 'Wooden fence', cost: { c: 15, l: 4 }, happy: [3, 1], building: 'lumber-mill' },
  'planter': { name: 'Wooden planter', cost: { c: 30, l: 6 }, happy: [5, 1], building: 'lumber-mill' },
  'crates': { name: 'Crates', cost: { c: 10, l: 5 }, happy: [2, 1], building: 'lumber-mill' },
  'cafe-table': { name: 'Café table', cost: { c: 60, l: 5 }, happy: [5, 1], building: 'tea-shop' },
  'parasol': { name: 'Parasol', cost: { c: 50, l: 3 }, happy: [5, 1], building: 'tea-shop' },
  'giant-die': { name: 'Big die', cost: { c: 80, l: 8 }, happy: [6, 1], building: 'dice-workshop' },
  'flower-cart': { name: 'Flower cart', cost: { c: 120, l: 10 }, happy: [8, 2], building: 'florist' },
  'flower-bed': { name: 'Flower bed', cost: { c: 60 }, happy: [6, 1], building: 'florist' },
  'hedge': { name: 'Hedge', cost: { c: 40 }, happy: [6, 2], level: 10 },
  'lamp-post': { name: 'Iron lamp post', cost: { c: 80, s: 4 }, happy: [4, 1], level: 10 },
  'birdbath': { name: 'Birdbath', cost: { c: 90, s: 6 }, happy: [5, 1], level: 11 },
  'bunting': { name: 'Bunting', cost: { c: 60 }, happy: [5, 1], level: 12 },
  'statue': { name: 'Statue', cost: { c: 400, s: 40 }, happy: [15, 3], building: 'stone-quarry' },
  'fountain': { name: 'Fountain', cost: { c: 600, s: 60 }, happy: [15, 3], level: 15 },
  'cherry-tree': { name: 'Cherry tree', cost: { c: 150 }, happy: [8, 2], level: 15 },
  'bus-shelter': { name: 'Bus shelter', cost: { c: 200, m: 10 }, happy: [5, 1], level: 16 },
  'iron-fence': { name: 'Iron fence', cost: { c: 40, m: 2 }, happy: [3, 1], building: 'metal-foundry' },
  'cat-tree': { name: 'Cat tree', cost: { c: 150, l: 10 }, happy: [6, 1], building: 'pet-shop' },
  'topiary': { name: 'Topiary', cost: { c: 300 }, happy: [8, 2], level: 30 },
  'gazebo': { name: 'Bandstand gazebo', cost: { c: 2000, l: 100, m: 40 }, happy: [18, 3], level: 30 },
  'founder-statue': { name: "Town founder's statue", cost: { c: 5000, s: 200 }, happy: [25, 4], level: 32 },
  // big decor (size = footprint in tiles), added 2026-12-20
  'wildflower-meadow': { name: 'Wildflower meadow', size: [3, 3], cost: { c: 200 }, happy: [10, 3], level: 2 },
  'sunflower-patch': { name: 'Sunflower patch', size: [2, 2], cost: { c: 150 }, happy: [9, 2], level: 3 },
  'vegetable-plots': { name: 'Vegetable plots', size: [2, 2], cost: { c: 150, l: 15 }, happy: [8, 2], level: 3 },
  'hay-bales': { name: 'Hay bales', size: [2, 2], cost: { c: 120, l: 20 }, happy: [7, 2], building: 'lumber-mill' },
  'pumpkin-patch': { name: 'Pumpkin patch', size: [2, 2], cost: { c: 180, l: 10 }, happy: [9, 2], level: 4 },
  'wheat-field': { name: 'Wheat field', size: [3, 3], cost: { c: 250, l: 15 }, happy: [10, 3], level: 5 },
  'tulip-field': { name: 'Tulip field', size: [3, 3], cost: { c: 400 }, happy: [14, 3], building: 'florist' },
  'lavender-rows': { name: 'Lavender rows', size: [3, 3], cost: { c: 450 }, happy: [14, 3], building: 'florist' },
  'rose-garden': { name: 'Rose garden', size: [2, 2], cost: { c: 300, l: 10 }, happy: [12, 2], building: 'florist' },
  'duck-pond': { name: 'Duck pond', size: [3, 3], cost: { c: 500, l: 20 }, happy: [16, 3], level: 6 },
  'apple-orchard': { name: 'Apple orchard', size: [3, 3], cost: { c: 600, l: 20 }, happy: [15, 3], level: 7 },
  'beehives': { name: 'Beehives', size: [2, 2], cost: { c: 350, l: 20 }, happy: [12, 2], level: 8 },
  'corn-maze': { name: 'Corn maze', size: [4, 4], cost: { c: 1500, l: 60 }, happy: [22, 4], level: 12 },
  'windmill': { name: 'Windmill', size: [2, 2], cost: { c: 2000, l: 120, s: 60 }, happy: [20, 4], level: 14 },
  'vineyard': { name: 'Vineyard', size: [3, 3], cost: { c: 2500, l: 100, s: 40 }, happy: [22, 4], level: 16 },
};

// Giant debris on new land. keep = can be left as a happy feature.
export const DEBRIS = {
  leaf: { name: 'Fallen leaf', size: [2, 2], time: 1 * HOUR, cost: 40, tube: 0.02 },
  button: { name: 'Dropped button', size: [1, 1], time: 30 * MIN, cost: 20, tube: 0.04 },
  acorn: { name: 'Acorn', size: [1, 1], time: 20 * MIN, cost: 15, tube: 0.02 },
  puddle: { name: 'Rain puddle', size: [2, 2], time: 2 * HOUR, cost: 60, tube: 0.02, keep: [10, 3] },
  pebble: { name: 'Mossy pebble', size: [1, 1], time: 45 * MIN, cost: 30, tube: 0.02, keep: [6, 2] },
  twig: { name: 'Twig', size: [3, 1], time: 3 * HOUR, cost: 80, tube: 0.06 },
  bottlecap: { name: 'Bottle cap', size: [2, 2], time: 12 * HOUR, cost: 300, tube: 0.25 },
};

// Land plots: nth purchase costs and needs this level.
export const plotCost = (n) => Math.round((300 + 160 * n * n) / 50) * 50;
export const plotLevel = (n) => Math.min(30, 2 + Math.floor(n * 0.8));

// Blueprint tubes
export const TUBES = {
  plain: { name: 'Plain tube', time: 1 * HOUR, odds: { common: 70, uncommon: 25, rare: 5, legendary: 0 } },
  fine: { name: 'Fine tube', time: 8 * HOUR, odds: { common: 35, uncommon: 40, rare: 20, legendary: 5 } },
  gilded: { name: 'Gilded tube', time: 24 * HOUR, odds: { common: 0, uncommon: 35, rare: 45, legendary: 20 } },
};
export const PITY_MAX = 8; // duplicates or commons in a row before a guaranteed rare or better

// Level-up rewards
export const levelReward = (L) => {
  const r = { coins: 100 * L, tubes: [] };
  if ([10, 15, 20, 30, 40].includes(L)) r.tubes.push('gilded');
  else if (L % 5 === 0) r.tubes.push('fine');
  else if (L % 3 === 0) r.tubes.push('plain');
  return r;
};

// Minigame plays bank up to this many.
export const PLAY_BANK = 3;
