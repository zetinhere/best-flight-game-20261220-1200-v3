// Emberwing world: the Ashen Isles at dusk. One analytic heightfield —
// a smoking volcano, basalt ridges, pine slopes, black-sand shore and a
// lava river — plus beacon towers, the nest crag, ballista posts, storm
// cells and the three missions. Everything is deterministic: the same
// seed grows the same isles on every load, no assets, no network.

export const WORLD = {
  radius: 2700,          // playable disc, metres
  seaLevel: 0,
  volcano: { x: -980, z: -760, height: 640, crater: 150 },
  nest: { x: 1180, z: 980 },        // home crag, south-east
  sunAzimuth: -2.25,                // dusk sun low in the west
};

// --- deterministic value noise -------------------------------------------
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise(x * freq, z * freq);
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// --- terrain height --------------------------------------------------------
// Island falloff + ridged fbm + the volcano cone with a crater bowl, and
// a flattened nest crag so the landing target reads from the air.
export function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  const fall = clamp(1 - Math.pow(d / 2650, 2.6), 0, 1);
  let h = -46 + fall * 120;
  const ridge = 1 - Math.abs(2 * fbm(x * 0.00042 + 7.3, z * 0.00042 - 2.1, 4) - 1);
  h += fall * ridge * ridge * 330;
  h += fall * fbm(x * 0.0016, z * 0.0016, 3) * 70;
  // volcano cone, crater dip, lava shoulder on its south-east flank
  const v = WORLD.volcano;
  const vd = Math.hypot(x - v.x, z - v.z);
  const cone = Math.max(0, 1 - vd / 1250);
  h += Math.pow(cone, 1.55) * v.height;
  if (vd < v.crater) h -= (1 - vd / v.crater) * 120;
  // nest crag: a calm flat top above the south-east shore
  const nd = Math.hypot(x - WORLD.nest.x, z - WORLD.nest.z);
  const nestTop = 262;
  if (nd < 300) h = lerp(nestTop, h, clamp((nd - 78) / 222, 0, 1));
  return h;
}

// Lava heat 0..1: crater pool + the river running down to the sea.
// Drives terrain colour, the thermal columns and the ember refill.
export function lavaHeat(x, z) {
  const v = WORLD.volcano;
  const vd = Math.hypot(x - v.x, z - v.z);
  let heat = clamp(1 - vd / 190, 0, 1);
  // river: a wobbling line from crater toward the south shore
  const t = clamp((z - v.z) / 1750, 0, 1);
  const riverX = v.x + 260 * t + Math.sin(t * 9.0) * 130;
  const rd = Math.abs(x - riverX);
  if (z > v.z && z < v.z + 1750) heat = Math.max(heat, clamp(1 - rd / 34, 0, 1) * (1 - t * 0.35));
  return heat;
}

// Thermal lift (m/s) from lava heat and the sun-warmed west slopes.
export function thermalLift(x, y, z) {
  const heat = lavaHeat(x, z);
  const ground = terrainHeight(x, z);
  const agl = Math.max(0, y - ground);
  let lift = heat * 13 * clamp(1 - agl / 900, 0, 1);
  const vd = Math.hypot(x - WORLD.volcano.x, z - WORLD.volcano.z);
  if (vd < 520) lift += 7 * clamp(1 - vd / 520, 0, 1) * clamp(1 - agl / 1100, 0, 1);
  return lift;
}

// --- beacon towers ---------------------------------------------------------
// Stone watch-towers with an unlit brazier bowl on top. Wake one by
// breathing fire into the bowl; the flame then burns for the isles.
export const TOWERS = [
  { name: "Shorewatch",  x: 620,   z: 1420 },
  { name: "Pinefall",    x: -240,  z: 880 },
  { name: "Gullspire",   x: -1620, z: 420 },
  { name: "Emberford",   x: -420,  z: -60 },
  { name: "Ashgate",     x: 540,   z: -420 },
  { name: "Stormcrown",  x: 1420,  z: -980 },
  { name: "Widowpeak",   x: 180,   z: -1560 },
  { name: "Cinderholt",  x: -1560, z: -1380 },
].map((t) => ({ ...t, ground: terrainHeight(t.x, t.z), height: 92, lit: false, flame: 0 }));
for (const t of TOWERS) t.top = t.ground + t.height;

// Ballista posts guard the later missions; bolts are slow, loud, dodgeable.
export const BALLISTAE = [
  { x: 60, z: 300 }, { x: 900, z: -140 }, { x: -900, z: 180 },
  { x: 980, z: -640 }, { x: -180, z: -1080 }, { x: -1180, z: -980 },
].map((b) => ({ ...b, ground: terrainHeight(b.x, b.z), cooldown: 2 + Math.random() * 2 }));

// Storm cells: bruised cloud towers that buffet and sting.
export const STORMS = [
  { x: 1050, z: -1250, r: 430 }, { x: -350, z: -1750, r: 380 },
  { x: -1850, z: -350, r: 400 },
];

// Pine forest: seeded scatter on gentle, low ground only.
export const TREES = [];
{
  let seed = 1234567;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0, ((seed >>> 0) / 4294967296));
  for (let i = 0; i < 2600 && TREES.length < 720; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 2350;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (h < 14 || h > 300 || lavaHeat(x, z) > 0.05) continue;
    const slope = Math.abs(terrainHeight(x + 26, z) - h) + Math.abs(terrainHeight(x, z + 26) - h);
    if (slope > 30) continue;
    TREES.push({ x, z, h, s: 0.75 + rnd() * 0.9, lean: (rnd() - 0.5) * 0.14 });
  }
}

// Drifting dusk clouds and volcano smoke anchors.
export const CLOUDS = [];
{
  let seed = 987654;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0, ((seed >>> 0) / 4294967296));
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, r = 500 + rnd() * 2900;
    CLOUDS.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r,
      y: 620 + rnd() * 420, s: 260 + rnd() * 520, drift: 2 + rnd() * 4,
      tone: rnd(),
    });
  }
}

// --- missions --------------------------------------------------------------
export const MISSIONS = [
  {
    id: 1, name: "First Embers", time: "Dusk",
    brief: "Wake Shorewatch, Pinefall and Gullspire, then land on the nest crag.",
    towers: [0, 1, 2], ballistae: 0, storms: false, par: 210,
    start: { x: 1180, y: 430, z: 1560, heading: -0.5 },
    sky: 0, // dusk
  },
  {
    id: 2, name: "The Ballista Coast", time: "Last light",
    brief: "Emberford, Ashgate and Stormcrown burn behind ballista posts. Weave, breathe, come home.",
    towers: [3, 4, 5], ballistae: 4, storms: false, par: 260,
    start: { x: 1500, y: 520, z: 700, heading: -1.9 },
    sky: 1, // deeper dusk
  },
  {
    id: 3, name: "Stormcrown Vigil", time: "Nightfall",
    brief: "Widowpeak and Cinderholt in the storm dark, then every flame lit: land the vigil home.",
    towers: [6, 7, 5, 3], ballistae: 6, storms: true, par: 340,
    start: { x: 1180, y: 560, z: 1560, heading: -2.6 },
    sky: 2, // nightfall
  },
];
export const NEST = { ...WORLD.nest, top: terrainHeight(WORLD.nest.x, WORLD.nest.z), r: 95 };
