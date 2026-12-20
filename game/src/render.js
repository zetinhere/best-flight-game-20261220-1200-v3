// Emberwing renderer: a small software-3D painter on canvas 2D.
// The Ashen Isles heightfield is baked once into a coloured grid; each
// frame projects terrain, sea, towers, pines, the dragon and particles
// through a chase camera and paints far-to-near with dusk fog. The
// dragon is built from shaded polygons — membrane wings, spined back,
// horned head — large in frame, because she is the aircraft.

import { terrainHeight, lavaHeat, fbm, TOWERS, BALLISTAE, TREES, CLOUDS, STORMS, NEST, WORLD } from "./world.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export const SKIES = [
  { top: "#33205c", mid: "#8a3a63", horizon: "#ff9a4d", sun: "#ffe3b0", fog: [198, 110, 92], stars: 0.25, sea: "#2c2a55" },
  { top: "#241644", mid: "#6d2c58", horizon: "#f47a3e", sun: "#ffd9a0", fog: [178, 96, 84], stars: 0.55, sea: "#232046" },
  { top: "#120e30", mid: "#45265c", horizon: "#d95f42", sun: "#ffc98a", fog: [132, 76, 78], stars: 1.0, sea: "#191736" },
];

function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t) | 0, lerp(c1[1], c2[1], t) | 0, lerp(c1[2], c2[2], t) | 0];
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// --- baked terrain grid ----------------------------------------------------
const GRID_STEP = 72, GRID_R = 2940;
const GN = Math.floor((GRID_R * 2) / GRID_STEP) + 1;
const gridH = new Float32Array(GN * GN);
const gridC = new Array(GN * GN);
const SUN_DIR = (() => {
  const az = WORLD.sunAzimuth;
  return [Math.sin(az) * 0.82, 0.42, -Math.cos(az) * 0.82];
})();

function terrainColour(x, z, h) {
  const heat = lavaHeat(x, z);
  if (heat > 0.55) return mix([255, 92, 18], [255, 196, 64], heat);
  if (heat > 0.12) return mix([52, 30, 34], [214, 74, 22], (heat - 0.12) / 0.5);
  const n = fbm(x * 0.004 + 3.1, z * 0.004 - 1.7, 3);
  const detail = fbm(x * 0.021 - 5.2, z * 0.021 + 8.4, 2);
  let c;
  if (h < -6) c = mix([34, 42, 92], [52, 58, 122], n);                  // sea floor tint
  else if (h < 7) c = mix([214, 168, 112], [240, 198, 140], n);        // black-gold shore
  else if (h < 110) c = mix([52, 104, 58], [116, 150, 70], n);         // pine meadow
  else if (h < 260) c = mix([76, 108, 62], [142, 128, 84], n);         // scrub slopes
  else if (h < 440) c = mix([104, 86, 88], [158, 130, 116], n);        // basalt rock
  else c = mix([142, 122, 126], [222, 204, 204], n);                   // ash crown
  c = mix(c, [c[0] * 0.72, c[1] * 0.78, c[2] * 0.85], detail * 0.55);  // mottling
  const band = 1 + Math.sin(h * 0.105) * 0.055;                          // contour terraces
  c = [c[0] * band, c[1] * band, c[2] * band];
  // slope shading from the dusk sun, steep faces go bare rock
  const e = 30;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  const steep = clamp(Math.hypot(dx, dz) / (2 * e) - 0.55, 0, 1);
  if (h > 7) c = mix(c, [128, 104, 102], steep * 0.8);
  const inv = 1 / Math.hypot(dx, 2 * e, dz);
  const sunDot = (-dx * SUN_DIR[0] + 2 * e * SUN_DIR[1] - dz * SUN_DIR[2]) * inv;
  const shade = clamp(0.72 + sunDot * 0.85, 0.48, 1.42); // flat ground ~1.08
  return [clamp(c[0] * shade, 0, 255) | 0, clamp(c[1] * shade, 0, 255) | 0, clamp(c[2] * shade, 0, 255) | 0];
}
for (let j = 0; j < GN; j++) {
  for (let i = 0; i < GN; i++) {
    const x = -GRID_R + i * GRID_STEP, z = -GRID_R + j * GRID_STEP;
    const h = terrainHeight(x, z);
    gridH[j * GN + i] = h;
    gridC[j * GN + i] = terrainColour(x, z, h);
  }
}

// stars, fixed on the sky dome
const STARS = [];
{
  let seed = 424242;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0, ((seed >>> 0) / 4294967296));
  for (let i = 0; i < 340; i++) STARS.push({ az: rnd() * Math.PI * 2, el: 0.12 + rnd() * 1.25, s: 0.6 + rnd() * 1.7, tw: rnd() * 6.28 });
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.W = canvas.width;
    this.H = canvas.height;
  }

  // view: {cam:{x,y,z,heading,pitch}, dragon, time, sky, particles,
  //        bolts, breathing, targetTower, landing, shake}
  draw(view) {
    const { ctx, W, H } = this;
    const sky = SKIES[view.sky] || SKIES[0];
    const cam = view.cam;
    const f = 880; // focal length px
    const ch = Math.cos(cam.heading), sh = Math.sin(cam.heading);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    // camera basis: forward / right / up in world space
    const fwd = [sh * cp, sp, -ch * cp];
    const right = [ch, 0, sh];
    const up = [-sh * sp, cp, ch * sp];
    const shakeX = view.shake ? (Math.random() - 0.5) * view.shake * 14 : 0;
    const shakeY = view.shake ? (Math.random() - 0.5) * view.shake * 11 : 0;
    const project = (x, y, z) => {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (cz < 2.5) return null;
      const cx = dx * right[0] + dy * right[1] + dz * right[2];
      const cy = dx * up[0] + dy * up[1] + dz * up[2];
      return [W / 2 + (cx / cz) * f + shakeX, H / 2 - (cy / cz) * f + shakeY, cz];
    };
    this.project = project;
    this.focal = f;

    this.drawSky(sky, cam, view.time, f);

    const polys = [];
    this.collectTerrain(polys, project, sky, view.time);
    this.collectTrees(polys, project, cam, sky);
    for (const t of TOWERS) this.collectTower(polys, project, t, view, sky);
    for (const b of BALLISTAE) this.collectBallista(polys, project, b, sky);
    this.collectNest(polys, project, view, sky);
    if (view.dragon) this.collectDragon(polys, project, view, sky);
    polys.sort((a, b) => b.depth - a.depth);
    for (const p of polys) {
      ctx.beginPath();
      ctx.moveTo(p.pts[0][0], p.pts[0][1]);
      for (let i = 1; i < p.pts.length; i++) ctx.lineTo(p.pts[i][0], p.pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = p.fill;
      ctx.fill();
      if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.lineWidth || 1; ctx.stroke(); }
    }
    this.drawClouds(project, sky, view);
    this.drawBolts(project, view);
    this.drawParticles(project, view);
    if (view.breathing && view.dragon) this.drawBreathGlow(project, view);
    // warm vignette, dusk grade
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(16,4,24,0.42)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawSky(sky, cam, time, f) {
    const { ctx, W, H } = this;
    const horizonY = H / 2 + Math.tan(-cam.pitch) * f;
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
    grad.addColorStop(0, sky.top);
    grad.addColorStop(0.55, sky.mid);
    grad.addColorStop(1, sky.horizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // sea base below horizon (terrain grid covers the near field)
    const sea = ctx.createLinearGradient(0, Math.max(horizonY, 0), 0, H);
    sea.addColorStop(0, sky.horizon);
    sea.addColorStop(0.12, sky.sea);
    sea.addColorStop(1, "#14102e");
    ctx.fillStyle = sea;
    if (horizonY < H) ctx.fillRect(0, Math.max(horizonY, 0), W, H);
    // stars
    if (sky.stars > 0) {
      for (const s of STARS) {
        let dAz = s.az - cam.heading;
        while (dAz > Math.PI) dAz -= Math.PI * 2;
        while (dAz < -Math.PI) dAz += Math.PI * 2;
        if (Math.abs(dAz) > 1.1) continue;
        const x = W / 2 + Math.tan(dAz) * f;
        const y = H / 2 - Math.tan(s.el - cam.pitch) * f;
        if (y < 0 || y > horizonY) continue;
        const tw = 0.55 + 0.45 * Math.sin(time * 2.1 + s.tw);
        ctx.fillStyle = `rgba(255,240,214,${(sky.stars * tw * clamp(1 - y / Math.max(horizonY, 1), 0, 1)).toFixed(3)})`;
        ctx.fillRect(x, y, s.s, s.s);
      }
    }
    // sun disc + glow, low in the west
    let dAz = WORLD.sunAzimuth - cam.heading;
    while (dAz > Math.PI) dAz -= Math.PI * 2;
    while (dAz < -Math.PI) dAz += Math.PI * 2;
    if (Math.abs(dAz) < 1.25) {
      const x = W / 2 + Math.tan(dAz) * f;
      const y = H / 2 - Math.tan(0.045 - cam.pitch) * f;
      const glow = ctx.createRadialGradient(x, y, 4, x, y, 340);
      glow.addColorStop(0, "rgba(255,190,110,0.85)");
      glow.addColorStop(0.25, "rgba(255,130,60,0.38)");
      glow.addColorStop(1, "rgba(255,110,50,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 340, y - 340, 680, 680);
      ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2);
      ctx.fillStyle = sky.sun; ctx.fill();
    }
  }

  fogged(colour, depth, sky, strength = 1) {
    const t = clamp(1 - Math.exp(-depth / 4600), 0, 0.82) * strength;
    return rgb(mix(colour, sky.fog, t));
  }

  collectTerrain(polys, project, sky, time) {
    const { W, H } = this;
    for (let j = 0; j < GN - 1; j++) {
      for (let i = 0; i < GN - 1; i++) {
        const x0 = -GRID_R + i * GRID_STEP, z0 = -GRID_R + j * GRID_STEP;
        const idx = j * GN + i;
        const h00 = gridH[idx], h10 = gridH[idx + 1], h01 = gridH[idx + GN], h11 = gridH[idx + GN + 1];
        const p00 = project(x0, Math.max(h00, -2), z0);
        const p10 = project(x0 + GRID_STEP, Math.max(h10, -2), z0);
        const p01 = project(x0, Math.max(h01, -2), z0 + GRID_STEP);
        const p11 = project(x0 + GRID_STEP, Math.max(h11, -2), z0 + GRID_STEP);
        if (!p00 || !p10 || !p01 || !p11) continue;
        const depth = (p00[2] + p11[2]) / 2;
        if (depth > 6200) continue;
        const minX = Math.min(p00[0], p10[0], p01[0], p11[0]);
        const maxX = Math.max(p00[0], p10[0], p01[0], p11[0]);
        const minY = Math.min(p00[1], p10[1], p01[1], p11[1]);
        const maxY = Math.max(p00[1], p10[1], p01[1], p11[1]);
        if (maxX < -80 || minX > W + 80 || maxY < -80 || minY > H + 80) continue;
        // average the four corner colours so facets melt into slopes
        const c00 = gridC[idx], c10 = gridC[idx + 1], c01 = gridC[idx + GN], c11 = gridC[idx + GN + 1];
        let colour = [
          (c00[0] + c10[0] + c01[0] + c11[0]) / 4,
          (c00[1] + c10[1] + c01[1] + c11[1]) / 4,
          (c00[2] + c10[2] + c01[2] + c11[2]) / 4,
        ];
        // living lava: breathe the glow
        if (colour[0] > 200 && colour[1] < 210) {
          const pulse = 0.86 + 0.14 * Math.sin(time * 2.6 + x0 * 0.01 + z0 * 0.013);
          colour = [clamp(colour[0] * pulse, 0, 255) | 0, clamp(colour[1] * pulse, 0, 255) | 0, colour[2]];
        }
        // sea cells catch the sunset
        const avgH = (h00 + h10 + h01 + h11) / 4;
        if (avgH < 2) {
          const sparkle = fbm(x0 * 0.006 + time * 0.05, z0 * 0.006, 2);
          colour = mix([40, 44, 96], [226, 116, 66], clamp((sparkle - 0.58) * 1.3, 0, 0.4));
        }
        polys.push({ pts: [p00, p10, p11, p01], depth, fill: this.fogged(colour, depth, sky) });
      }
    }
  }

  collectTrees(polys, project, cam, sky) {
    for (const t of TREES) {
      const dx = t.x - cam.x, dz = t.z - cam.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 1500 * 1500) continue;
      const base = project(t.x, t.h, t.z);
      const top = project(t.x + t.lean * 22 * t.s, t.h + 30 * t.s, t.z);
      if (!base || !top) continue;
      const w = (9 * t.s * this.focal) / base[2];
      if (w < 1.2) continue;
      const shade = 0.75 + 0.25 * ((t.x * 13 + t.z * 7) % 10) / 10;
      const colour = [30 * shade | 0, 58 * shade | 0, 40 * shade | 0];
      polys.push({
        pts: [[base[0] - w, base[1]], [base[0] + w, base[1]], top],
        depth: base[2], fill: this.fogged(colour, base[2], sky),
      });
      const mid = project(t.x, t.h + 13 * t.s, t.z);
      if (mid) polys.push({
        pts: [[mid[0] - w * 0.72, mid[1]], [mid[0] + w * 0.72, mid[1]], top],
        depth: base[2] - 0.5, fill: this.fogged([42, 78, 50], base[2], sky),
      });
    }
  }

  box(polys, project, cx, baseY, cz, half, topY, colours, sky, taper = 0.78) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const bot = corners.map(([sx, sz]) => project(cx + sx * half, baseY, cz + sz * half));
    const top = corners.map(([sx, sz]) => project(cx + sx * half * taper, topY, cz + sz * half * taper));
    if (bot.some((p) => !p) || top.some((p) => !p)) return null;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const depth = (bot[i][2] + bot[j][2]) / 2;
      polys.push({ pts: [bot[i], bot[j], top[j], top[i]], depth, fill: this.fogged(colours[i % colours.length], depth, sky) });
    }
    const depth = top.reduce((s, p) => s + p[2], 0) / 4;
    polys.push({ pts: top, depth: depth - 0.4, fill: this.fogged(colours[0], depth, sky) });
    return top;
  }

  collectTower(polys, project, t, view, sky) {
    const stone = [[104, 92, 96], [82, 72, 80], [92, 80, 86], [74, 64, 72]];
    this.box(polys, project, t.x, t.ground - 6, t.z, 17, t.top, stone, sky, 0.72);
    // crenellated crown + brazier bowl
    this.box(polys, project, t.x, t.top, t.z, 15, t.top + 7, [[120, 104, 104]], sky, 1.0);
    this.box(polys, project, t.x, t.top + 7, t.z, 8, t.top + 15, [[46, 38, 42]], sky, 1.25);
    const bowl = project(t.x, t.top + 16, t.z);
    if (!bowl) return;
    const isTarget = view.targetTower === t;
    if (t.lit) {
      const r = (15 * this.focal) / bowl[2] * (0.9 + 0.18 * Math.sin(view.time * 7 + t.x));
      polys.push({
        pts: [[bowl[0] - r, bowl[1]], [bowl[0], bowl[1] - r * 2.6], [bowl[0] + r, bowl[1]]],
        depth: bowl[2] - 1, fill: "rgba(255,140,40,0.88)",
      });
      polys.push({
        pts: [[bowl[0] - r * 0.55, bowl[1]], [bowl[0], bowl[1] - r * 1.8], [bowl[0] + r * 0.55, bowl[1]]],
        depth: bowl[2] - 1.2, fill: "rgba(255,214,110,0.95)",
      });
    } else if (isTarget) {
      // golden beacon pillar + pulsing ring: the objective reads at range
      const topP = project(t.x, t.top + 330, t.z);
      if (topP) {
        const w = Math.max(3, (7 * this.focal) / bowl[2]);
        polys.push({
          pts: [[bowl[0] - w, bowl[1]], [bowl[0] + w, bowl[1]], [topP[0] + w * 0.4, topP[1]], [topP[0] - w * 0.4, topP[1]]],
          depth: bowl[2] - 2, fill: `rgba(255,196,84,${0.20 + 0.10 * Math.sin(view.time * 3.2)})`,
        });
      }
      const rr = (34 + 7 * Math.sin(view.time * 3.2)) * this.focal / bowl[2];
      polys.push({
        pts: [[bowl[0] - rr, bowl[1]], [bowl[0], bowl[1] - rr * 0.34], [bowl[0] + rr, bowl[1]], [bowl[0], bowl[1] + rr * 0.34]],
        depth: bowl[2] - 1.5, fill: "rgba(255,196,84,0.10)", stroke: "rgba(255,210,110,0.95)", lineWidth: 2.5,
      });
    }
  }

  collectBallista(polys, project, b, sky) {
    this.box(polys, project, b.x, b.ground - 4, b.z, 11, b.ground + 16, [[88, 70, 58], [70, 56, 48]], sky, 0.85);
    const c = project(b.x, b.ground + 22, b.z);
    if (!c) return;
    const w = (26 * this.focal) / c[2];
    polys.push({
      pts: [[c[0] - w, c[1] + w * 0.22], [c[0], c[1] - w * 0.3], [c[0] + w, c[1] + w * 0.22], [c[0], c[1] + w * 0.05]],
      depth: c[2] - 0.6, fill: this.fogged([122, 88, 58], c[2], sky),
    });
  }

  collectNest(polys, project, view, sky) {
    const c = project(NEST.x, NEST.top + 2, NEST.z);
    if (!c) return;
    // ring of standing stones + woven nest disc
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      const sx = NEST.x + Math.cos(a) * NEST.r, sz = NEST.z + Math.sin(a) * NEST.r;
      this.box(polys, project, sx, terrainHeight(sx, sz) - 3, sz, 7, terrainHeight(sx, sz) + 26 + (i % 3) * 7,
        [[112, 98, 100], [90, 78, 84]], sky, 0.6);
    }
    const r = (NEST.r * this.focal) / c[2];
    polys.push({
      pts: [[c[0] - r, c[1]], [c[0], c[1] - r * 0.36], [c[0] + r, c[1]], [c[0], c[1] + r * 0.36]],
      depth: c[2] - 1,
      fill: view.landing ? `rgba(120,255,170,${0.14 + 0.08 * Math.sin(view.time * 4)})` : "rgba(150,110,70,0.35)",
      stroke: view.landing ? "rgba(150,255,190,0.95)" : "rgba(220,180,120,0.5)",
      lineWidth: 2.5,
    });
    if (view.landing) {
      const topP = project(NEST.x, NEST.top + 300, NEST.z);
      if (topP) {
        const w = Math.max(3, (8 * this.focal) / c[2]);
        polys.push({
          pts: [[c[0] - w, c[1]], [c[0] + w, c[1]], [topP[0] + w * 0.4, topP[1]], [topP[0] - w * 0.4, topP[1]]],
          depth: c[2] - 2, fill: `rgba(140,255,180,${0.16 + 0.08 * Math.sin(view.time * 3)})`,
        });
      }
    }
  }

  // The dragon herself: local space x=right, y=up, z=forward.
  collectDragon(polys, project, view, sky) {
    const d = view.dragon;
    const ch = Math.cos(d.heading), sh = Math.sin(d.heading);
    const cp = Math.cos(d.pitch), sp = Math.sin(d.pitch);
    const cb = Math.cos(d.bank), sb = Math.sin(d.bank);
    const toWorld = (lx, ly, lz) => {
      // bank roll around forward axis, then pitch, then heading
      const rx = lx * cb - ly * sb, ry = lx * sb + ly * cb;
      const py = ry * cp + lz * sp, pz = -ry * sp + lz * cp;
      return [
        d.x + rx * ch + pz * sh,
        d.y + py,
        d.z + rx * sh - pz * ch,
      ];
    };
    const P = (lx, ly, lz) => { const w = toWorld(lx, ly, lz); return project(w[0], w[1], w[2]); };
    const quad = (a, b, c, e, fill, stroke) => {
      const pts = [P(...a), P(...b), P(...c), P(...e)];
      if (pts.some((p) => !p)) return;
      polys.push({ pts, depth: pts.reduce((s, p) => s + p[2], 0) / 4 - 3, fill, stroke });
    };
    const tri = (a, b, c, fill) => {
      const pts = [P(...a), P(...b), P(...c)];
      if (pts.some((p) => !p)) return;
      polys.push({ pts, depth: pts.reduce((s, p) => s + p[2], 0) / 3 - 3, fill });
    };

    const scale = "#a82c3e", scaleDark = "#7c1e30", scaleLit = "#cc4a50";
    const belly = "#f0b264", membrane = "rgba(196,72,52,0.94)", membraneDark = "rgba(150,44,44,0.94)";
    const membraneTip = "rgba(226,104,58,0.94)";
    const bone = "#e9dcc0";

    // wings first (behind body in painter order via depth anyway)
    const flap = Math.sin(d.flapPhase) * d.flapAmp;
    for (const side of [-1, 1]) {
      // permanent dihedral so a glide still reads as wings, not planks;
      // the trailing edge scallops between finger spars
      const lift = flap;
      const shoulder = [side * 2.6, 1.9, 2.8];
      const elbow = [side * 12.0, 4.6 + lift * 6.5, 0.6];
      const wrist = [side * 21.0, 6.4 + lift * 11.5, -1.6];
      const tip = [side * 28.5, 7.2 + lift * 15.5, -6.0];
      const trail1 = [side * 19.5, 3.4 + lift * 8.0, -10.5];
      const scallop = [side * 14.5, 2.2 + lift * 5.5, -8.2];
      const trail2 = [side * 10.5, 1.8 + lift * 4.0, -9.0];
      const hip = [side * 2.8, 0.5, -7.0];
      const mem = side > 0 ? membrane : membraneDark;
      quad(shoulder, elbow, trail2, hip, mem);
      tri(elbow, scallop, trail2, mem);
      quad(elbow, wrist, trail1, scallop, mem);
      tri(wrist, tip, trail1, side > 0 ? membraneTip : mem);
      // wing arm bones over the membrane
      quad(shoulder, elbow, [elbow[0], elbow[1] - 0.9, elbow[2] - 0.6], [shoulder[0], shoulder[1] - 1.1, shoulder[2] - 0.6], scaleDark);
      quad(elbow, wrist, [wrist[0], wrist[1] - 0.7, wrist[2] - 0.5], [elbow[0], elbow[1] - 0.9, elbow[2] - 0.6], scaleDark);
      tri(wrist, tip, [wrist[0], wrist[1] - 0.7, wrist[2] - 0.5], scaleDark);
      // finger spars
      tri(elbow, trail2, [elbow[0] * 0.98, elbow[1] - 0.5, elbow[2] - 0.4], scaleDark);
      tri(wrist, trail1, [wrist[0] * 0.98, wrist[1] - 0.5, wrist[2] - 0.4], scaleDark);
      // wing claw at the wrist
      tri(wrist, [wrist[0] + side * 1.6, wrist[1] + 1.5, wrist[2] + 1.8], [wrist[0], wrist[1] - 0.6, wrist[2]], bone);
    }

    // tail: tapering segments with a spade, swaying against the bank
    const sway = Math.sin(view.time * 1.7) * 1.6 - d.bank * 5;
    let prev = [0, 0.3, -6.0], prevW = 2.3;
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const seg = [sway * t * t, 0.3 + Math.sin(view.time * 2.2 - i) * 0.35, -6 - i * 4.6];
      const w = 2.3 * (1 - t * 0.78);
      quad([prev[0] - prevW, prev[1], prev[2]], [prev[0] + prevW, prev[1], prev[2]],
           [seg[0] + w, seg[1], seg[2]], [seg[0] - w, seg[1], seg[2]], i % 2 ? scale : scaleDark);
      tri([seg[0], seg[1] + w * 0.7, seg[2]], [seg[0] - 0.5, seg[1] + w + 1.5, seg[2] - 1.6],
          [seg[0] + 0.5, seg[1] + w * 0.7, seg[2] - 1.8], bone);
      prev = seg; prevW = w;
    }
    tri([prev[0], prev[1] + 2.6, prev[2] - 3.4], [prev[0] - 2.6, prev[1], prev[2] - 0.6], [prev[0] + 2.6, prev[1], prev[2] - 0.6], scaleLit);
    tri([prev[0], prev[1] - 2.2, prev[2] - 3.2], [prev[0] - 2.6, prev[1], prev[2] - 0.6], [prev[0] + 2.6, prev[1], prev[2] - 0.6], scaleDark);

    // body barrel + glowing belly plates
    quad([-3.3, 0.2, -7.0], [3.3, 0.2, -7.0], [3.9, 0.7, 3.8], [-3.9, 0.7, 3.8], scale);
    quad([-3.9, 0.7, 3.8], [3.9, 0.7, 3.8], [2.7, 1.2, 8.0], [-2.7, 1.2, 8.0], scaleLit);
    quad([-3.3, 0.2, -7.0], [-3.9, 0.7, 3.8], [-3.4, -2.0, 4.6], [-2.9, -2.1, -5.8], scaleDark);
    quad([3.3, 0.2, -7.0], [2.9, -2.1, -5.8], [3.4, -2.0, 4.6], [3.9, 0.7, 3.8], scaleDark);
    quad([-2.9, -2.1, -5.8], [2.9, -2.1, -5.8], [3.4, -2.0, 4.6], [-3.4, -2.0, 4.6], belly);
    for (let i = 0; i < 4; i++) {
      const z0 = -4 + i * 2.3;
      quad([-2.75, -1.75, z0], [2.75, -1.75, z0], [2.75, -1.7, z0 + 0.5], [-2.75, -1.7, z0 + 0.5], "#c97f3a");
    }
    // back spines
    for (let i = 0; i < 5; i++) {
      const z0 = 5.5 - i * 2.8, hgt = 2.5 - Math.abs(i - 1.6) * 0.45;
      tri([-0.55, 1.5, z0], [0.55, 1.5, z0], [0, 1.5 + hgt, z0 - 1.5], bone);
    }
    // tucked legs with claws
    for (const side of [-1, 1]) {
      quad([side * 2.4, -1.2, 3.2], [side * 3.6, -1.6, 1.2], [side * 3.9, -3.4, -0.6], [side * 2.7, -3.2, 0.8], scaleDark);
      quad([side * 2.5, -1.2, -4.6], [side * 3.8, -1.7, -6.4], [side * 4.0, -3.5, -8.0], [side * 2.8, -3.3, -6.6], scaleDark);
      tri([side * 3.9, -3.4, -0.6], [side * 4.5, -4.3, 0.4], [side * 3.2, -3.6, 0.2], bone);
      tri([side * 4.0, -3.5, -8.0], [side * 4.6, -4.4, -7.0], [side * 3.3, -3.7, -7.2], bone);
    }

    // neck + horned head, jaw opens when breathing
    const jaw = view.breathing ? 1.15 : 0.18;
    quad([-1.9, 0.9, 7.0], [1.9, 0.9, 7.0], [1.35, 2.1, 11.5], [-1.35, 2.1, 11.5], scale);
    quad([-1.7, -0.9, 7.2], [1.7, -0.9, 7.2], [1.15, 0.4, 11.6], [-1.15, 0.4, 11.6], belly);
    quad([-1.45, 1.2, 11.2], [1.45, 1.2, 11.2], [1.05, 1.9, 15.6], [-1.05, 1.9, 15.6], scaleLit); // skull
    quad([-1.05, 1.0, 15.4], [1.05, 1.0, 15.4], [0.62, 1.25, 18.6], [-0.62, 1.25, 18.6], scale); // snout
    quad([-0.95, 1.0 - jaw, 15.2], [0.95, 1.0 - jaw, 15.2], [0.55, 0.75 - jaw, 18.2], [-0.55, 0.75 - jaw, 18.2], "#7c2a30"); // jaw
    if (view.breathing) {
      quad([-0.7, 0.95, 15.6], [0.7, 0.95, 15.6], [0.4, 0.8, 18.4], [-0.4, 0.8, 18.4], "#ffb347"); // fire in the mouth
    }
    for (const side of [-1, 1]) {
      // swept horns + ear fins + brow ridge
      tri([side * 1.15, 2.5, 12.4], [side * 2.5, 4.6, 8.6], [side * 0.55, 2.7, 11.6], bone);
      tri([side * 1.4, 1.9, 11.8], [side * 3.4, 2.6, 9.4], [side * 1.5, 0.9, 10.6], membrane);
      tri([side * 0.55, 2.35, 14.6], [side * 1.35, 2.3, 13.4], [side * 1.2, 1.95, 14.8], scaleDark);
      // teeth
      tri([side * 0.8, 1.0, 17.6], [side * 0.55, 1.0, 17.4], [side * 0.68, 0.25, 17.5], bone);
      tri([side * 0.85, 1.0, 16.2], [side * 0.6, 1.0, 16.0], [side * 0.72, 0.35, 16.1], bone);
    }
    // ember eyes: drawn as glow points after polygons via view hook
    view._eyes = [P(-1.02, 1.95, 14.7), P(1.02, 1.95, 14.7)];
    view._mouth = P(0, 0.9, 18.8);
  }

  drawClouds(project, sky, view) {
    const { ctx } = this;
    const sorted = [...CLOUDS].sort((a, b) =>
      Math.hypot(b.x - view.cam.x, b.z - view.cam.z) - Math.hypot(a.x - view.cam.x, a.z - view.cam.z));
    for (const c of sorted) {
      const x = c.x + ((view.time * c.drift) % 6000);
      const p = project(x > 3400 ? x - 6800 : x, c.y, c.z);
      if (!p || p[2] > 6500) continue;
      const r = (c.s * this.focal) / p[2];
      if (r < 6) continue;
      const warm = c.tone;
      const base = mix([58, 38, 82], [214, 110, 84], warm * 0.75);
      ctx.fillStyle = rgb(mix(base, sky.fog, clamp(1 - Math.exp(-p[2] / 3400), 0, 0.75)), 0.34);
      for (const [ox, oy, s] of [[0, 0, 1], [-0.55, 0.10, 0.66], [0.58, 0.08, 0.72], [0.1, -0.16, 0.6]]) {
        ctx.beginPath();
        ctx.ellipse(p[0] + ox * r, p[1] + oy * r * 0.32, r * s, r * s * 0.30, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // storm cells: dark bruised towers with lightning flicker
    if (view.storms) {
      for (const s of STORMS) {
        const p = project(s.x, 760, s.z);
        if (!p) continue;
        const r = (s.r * this.focal) / p[2];
        ctx.fillStyle = "rgba(34,26,58,0.72)";
        for (const [ox, oy, sc] of [[0, 0, 1], [-0.5, 0.22, 0.7], [0.52, 0.18, 0.76], [0, -0.3, 0.62]]) {
          ctx.beginPath();
          ctx.ellipse(p[0] + ox * r, p[1] + oy * r * 0.5, r * sc, r * sc * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (Math.sin(view.time * 0.9 + s.x) > 0.965) {
          ctx.strokeStyle = "rgba(220,225,255,0.9)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          let lx = p[0], ly = p[1] + r * 0.2;
          ctx.moveTo(lx, ly);
          for (let i = 0; i < 5; i++) { lx += (Math.random() - 0.5) * r * 0.24; ly += r * 0.22; ctx.lineTo(lx, ly); }
          ctx.stroke();
        }
      }
    }
  }

  drawBolts(project, view) {
    const { ctx } = this;
    for (const b of view.bolts || []) {
      const p = project(b.x, b.y, b.z);
      const tail = project(b.x - b.vx * 0.09, b.y - b.vy * 0.09, b.z - b.vz * 0.09);
      if (!p || !tail) continue;
      ctx.strokeStyle = "rgba(255,226,170,0.95)";
      ctx.lineWidth = Math.max(1.4, 260 / p[2]);
      ctx.beginPath(); ctx.moveTo(tail[0], tail[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      ctx.fillStyle = "#fff3d0";
      ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.6, 320 / p[2]), 0, Math.PI * 2); ctx.fill();
    }
  }

  drawParticles(project, view) {
    const { ctx } = this;
    const list = [...(view.particles || [])].sort((a, b) => b.depthHint - a.depthHint);
    for (const pt of list) {
      const p = project(pt.x, pt.y, pt.z);
      if (!p) continue;
      const r = Math.max(0.8, (pt.size * this.focal) / p[2]);
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      if (pt.kind === "flame") ctx.fillStyle = `rgba(255,${120 + (a * 110) | 0},36,${(a * 0.85).toFixed(3)})`;
      else if (pt.kind === "ember") ctx.fillStyle = `rgba(255,196,92,${(a * 0.95).toFixed(3)})`;
      else if (pt.kind === "smoke") ctx.fillStyle = `rgba(88,70,96,${(a * 0.20).toFixed(3)})`;
      else if (pt.kind === "spark") ctx.fillStyle = `rgba(255,240,190,${a.toFixed(3)})`;
      else ctx.fillStyle = `rgba(255,170,80,${(a * 0.8).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill();
    }
    // glowing eyes over the head polygons
    if (view._eyes) {
      for (const e of view._eyes) {
        if (!e) continue;
        const r = Math.max(1.6, 420 / e[2]);
        const g = ctx.createRadialGradient(e[0], e[1], 0, e[0], e[1], r * 3.2);
        g.addColorStop(0, "rgba(255,210,110,0.95)");
        g.addColorStop(0.4, "rgba(255,140,40,0.55)");
        g.addColorStop(1, "rgba(255,120,30,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(e[0], e[1], r * 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawBreathGlow(project, view) {
    const { ctx } = this;
    const m = view._mouth;
    if (!m) return;
    const r = Math.max(14, 2400 / m[2]);
    const g = ctx.createRadialGradient(m[0], m[1], 0, m[0], m[1], r);
    g.addColorStop(0, "rgba(255,220,150,0.55)");
    g.addColorStop(0.45, "rgba(255,130,40,0.24)");
    g.addColorStop(1, "rgba(255,100,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(m[0], m[1], r, 0, Math.PI * 2); ctx.fill();
  }
}
