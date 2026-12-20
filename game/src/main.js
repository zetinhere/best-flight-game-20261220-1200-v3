// Emberwing — Wake the Beacons. You are a great ember dragon over the
// Ashen Isles at dusk: flap and glide on lava thermals, breathe fire
// into dark watch-towers to wake their beacons, weave past ballista
// bolts and storm cells, then land slow and gentle on the nest crag.
// Three missions, one campaign, everything procedural and offline.

import { Renderer } from "./render.js";
import { drawHud, drawTitle, drawPause, drawEnd } from "./hud.js";
import { EmberAudio } from "./audio.js";
import {
  MISSIONS, TOWERS, BALLISTAE, STORMS, NEST,
  terrainHeight, thermalLift, lavaHeat,
} from "./world.js";

const canvas = document.getElementById("game");
const renderer = new Renderer(canvas);
const ctx = renderer.ctx, W = renderer.W, H = renderer.H;
const audio = new EmberAudio();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

const params = new URLSearchParams(location.search);
const SHOT = params.get("shot");

const S = {
  state: "title",            // title | fly | pause | win | lose | campaign
  time: 0, elapsed: 0,
  mission: MISSIONS[0],
  dragon: { x: 1180, y: 430, z: 1560, heading: -0.5, pitch: 0, bank: 0, speed: 34, vy: 0, flapPhase: 0, flapAmp: 0.25 },
  cam: { x: 0, y: 0, z: 0, heading: 0, pitch: 0 },
  hp: 5, ember: 100, stamina: 100,
  breathing: false, landing: false, lift: 0, shake: 0,
  target: null, targetName: "",
  score: 0, stats: null, endLine: "",
  particles: [], bolts: [],
  toast: null, hint: "",
  invuln: 0, stallWarned: 0,
};
S.stats = freshStats();
function freshStats() { return { beacons: 0, nearMiss: 0, thermal: 0, timeBonus: 0 }; }

const keys = new Set();
const mouse = { down: false, x: 0, y: 0, steerX: 0, steerY: 0, active: false };

function resetMission(index) {
  S.mission = MISSIONS[index];
  for (const t of TOWERS) { t.lit = false; t.flame = 0; }
  for (const b of BALLISTAE) b.cooldown = 2.5 + Math.random() * 2;
  const st = S.mission.start;
  Object.assign(S.dragon, {
    x: st.x, y: st.y, z: st.z, heading: st.heading,
    pitch: 0.02, bank: 0, speed: 36, vy: 0, flapPhase: 0, flapAmp: 0.3,
  });
  S.hp = 5; S.ember = 100; S.stamina = 100;
  S.elapsed = 0; S.landing = false; S.breathing = false;
  S.particles.length = 0; S.bolts.length = 0;
  S.stats = freshStats(); S.score = 0; S.invuln = 0; S.shake = 0;
  S.hint = "A/D turn · W climb · S dive · SPACE flap · F breathe fire into the golden ring";
  updateTarget();
  snapCamera();
}

function updateTarget() {
  const next = S.mission.towers.map((i) => TOWERS[i]).find((t) => !t.lit);
  if (next) {
    S.target = next; S.targetName = next.name; S.landing = false;
  } else {
    S.target = NEST; S.targetName = "Nest crag — land slow"; S.landing = true;
  }
}

function toast(text, seconds = 3.2) {
  S.toast = { text, until: S.time + seconds };
}

function startMission(index) {
  resetMission(index);
  S.state = "fly";
  audio.ensure(); audio.roar();
  toast(`Mission ${S.mission.id}: ${S.mission.name} — ${S.mission.brief}`, 4.6);
}

// --- input -------------------------------------------------------------------
addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  audio.ensure();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === "KeyM") { audio.setMuted(!audio.muted); toast(audio.muted ? "Sound off" : "Sound on", 1.4); }
  if (S.state === "title" && (e.code === "Enter" || e.code === "Space")) startMission(0);
  else if (S.state === "fly" && (e.code === "KeyP" || e.code === "Escape")) { S.state = "pause"; audio.ui(); }
  else if (S.state === "pause" && (e.code === "KeyP" || e.code === "Enter" || e.code === "Escape")) { S.state = "fly"; audio.ui(); }
  else if ((S.state === "win") && e.code === "Enter") startMission(Math.min(2, S.mission.id));
  else if ((S.state === "campaign" || S.state === "lose") && e.code === "Enter") startMission(S.state === "campaign" ? 0 : S.mission.id - 1);
  else if (e.code === "KeyR" && S.state !== "title") startMission(S.mission.id - 1);
  else if (["Digit1", "Digit2", "Digit3"].includes(e.code) && S.state !== "title") {
    startMission(Number(e.code.slice(-1)) - 1);
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("pointerdown", (e) => {
  audio.ensure();
  mouse.down = true; mouse.active = true;
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (S.state === "title") startMission(0);
});
addEventListener("pointerup", () => { mouse.down = false; mouse.steerX = 0; mouse.steerY = 0; });
canvas.addEventListener("pointermove", (e) => {
  if (!mouse.down) return;
  mouse.steerX = clamp((e.clientX - mouse.x) / 160, -1, 1);
  mouse.steerY = clamp((e.clientY - mouse.y) / 160, -1, 1);
});

// --- particles ---------------------------------------------------------------
function spawn(kind, x, y, z, vx, vy, vz, life, size) {
  if (S.particles.length > 900) S.particles.splice(0, 60);
  S.particles.push({
    kind, x, y, z, vx, vy, vz, life, maxLife: life, size,
    depthHint: Math.hypot(x - S.cam.x, z - S.cam.z),
  });
}
function burst(kind, x, y, z, n, speed, life, size, up = 0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * speed;
    spawn(kind, x, y, z, Math.cos(a) * r, up + Math.random() * speed * 0.7, Math.sin(a) * r,
      life * (0.5 + Math.random() * 0.8), size * (0.6 + Math.random() * 0.9));
  }
}

// --- flight model --------------------------------------------------------------
// Flap-and-glide: wings give lift and thrust while stamina lasts; a dive
// trades height for speed; lava thermals are free altitude. Fire breath
// spends ember, refilled by skimming lava heat.
function stepFlight(dt) {
  const d = S.dragon;
  const left = keys.has("KeyA") || keys.has("ArrowLeft");
  const right = keys.has("KeyD") || keys.has("ArrowRight");
  const climb = keys.has("KeyW") || keys.has("ArrowUp");
  const dive = keys.has("KeyS") || keys.has("ArrowDown");
  const flapKey = keys.has("Space");
  const fireKey = keys.has("KeyF") || (mouse.down && Math.abs(mouse.steerX) < 0.12 && Math.abs(mouse.steerY) < 0.12);

  let bankTarget = (right ? 0.85 : 0) - (left ? 0.85 : 0) + mouse.steerX * 0.9;
  bankTarget = clamp(bankTarget, -1.05, 1.05);
  d.bank = lerp(d.bank, bankTarget, 1 - Math.exp(-dt * 3.4));
  const turnRate = Math.sin(d.bank) * clamp(d.speed / 34, 0.55, 1.5) * 0.62;
  d.heading += turnRate * dt;

  let pitchTarget = (climb ? 0.42 : 0) - (dive ? 0.55 : 0) - mouse.steerY * 0.5;
  if (!climb && !dive && Math.abs(mouse.steerY) < 0.05) pitchTarget = 0.0;
  d.pitch = lerp(d.pitch, clamp(pitchTarget, -0.72, 0.55), 1 - Math.exp(-dt * 2.6));

  const flapping = flapKey && S.stamina > 1;
  if (flapping) {
    S.stamina = Math.max(0, S.stamina - dt * 17);
    d.flapPhase += dt * 9.5;
    d.flapAmp = lerp(d.flapAmp, 1.0, dt * 6);
    if (Math.sin(d.flapPhase) > 0.92 && !d._flapSnd) { audio.flap(); d._flapSnd = true; }
    if (Math.sin(d.flapPhase) < 0) d._flapSnd = false;
  } else {
    S.stamina = Math.min(100, S.stamina + dt * (d.pitch < -0.1 ? 7 : 11));
    d.flapPhase += dt * 2.2;
    d.flapAmp = lerp(d.flapAmp, 0.16, dt * 3);
  }

  // energy: gravity along the flight path, drag, flap thrust
  const gravityAlong = -Math.sin(d.pitch) * 21;
  const drag = (d.speed - 30) * 0.16 + Math.abs(Math.sin(d.bank)) * 3.2;
  d.speed += (gravityAlong - drag + (flapping ? 13.5 : 0)) * dt;
  d.speed = clamp(d.speed, 6, 86);

  S.lift = thermalLift(d.x, d.y, d.z);
  if (S.lift > 1.2) S.stats.thermal += dt;
  const sink = d.speed < 16 ? 7.5 : 2.6 - clamp((d.speed - 16) / 40, 0, 1) * 1.1;
  const flapLift = flapping ? 9.5 * Math.max(0, Math.sin(d.flapPhase)) + 3.5 : 0;
  d.vy = Math.sin(d.pitch) * d.speed * 0.82 - sink + S.lift + flapLift;

  // storm cells buffet and sting
  if (S.mission.storms) {
    for (const st of STORMS) {
      const dist = Math.hypot(d.x - st.x, d.z - st.z);
      if (dist < st.r && d.y > 320) {
        d.vy += Math.sin(S.time * 7.3 + st.x) * 9 * dt * 8;
        d.heading += Math.sin(S.time * 5.1) * 0.16 * dt;
        S.shake = Math.max(S.shake, 0.35);
        if (Math.random() < dt * 0.22) hurt(1, "Lightning rakes your wings!");
      }
    }
  }

  const dirX = Math.sin(d.heading), dirZ = -Math.cos(d.heading);
  d.x += dirX * Math.cos(d.pitch) * d.speed * dt;
  d.z += dirZ * Math.cos(d.pitch) * d.speed * dt;
  d.y += d.vy * dt;
  d.y = Math.min(d.y, 1250);
  const rr = Math.hypot(d.x, d.z);
  if (rr > 3050) { // soft turn back toward the isles
    d.heading += Math.sin(Math.atan2(-d.x, d.z) - d.heading) * dt * 0.7;
    toast("The isles call you back — turn around", 1.6);
  }

  if (d.speed < 15 && S.time - S.stallWarned > 1.6) {
    S.stallWarned = S.time; audio.stall();
  }

  // ember refill over lava heat
  const heat = lavaHeat(d.x, d.z);
  if (heat > 0.08 && d.y - terrainHeight(d.x, d.z) < 420) {
    S.ember = Math.min(100, S.ember + dt * 26 * heat);
  } else {
    S.ember = Math.min(100, S.ember + dt * 2.2);
  }

  // fire breath
  S.breathing = fireKey && S.ember > 0.5;
  if (S.breathing) {
    S.ember = Math.max(0, S.ember - dt * 21);
    const mx = d.x + dirX * 19, my = d.y + 1 + Math.sin(d.pitch) * 16, mz = d.z + dirZ * 19;
    for (let i = 0; i < 9; i++) {
      const spread = 0.16;
      spawn("flame", mx, my, mz,
        dirX * (95 + Math.random() * 42) + (Math.random() - 0.5) * 60 * spread,
        Math.sin(d.pitch) * 80 + (Math.random() - 0.5) * 10,
        dirZ * (95 + Math.random() * 42) + (Math.random() - 0.5) * 60 * spread,
        0.42 + Math.random() * 0.38, 1.0 + Math.random() * 1.3);
    }
    if (Math.random() < dt * 9) spawn("ember", mx, my, mz, dirX * 30, 3, dirZ * 30, 1.1, 1.4);
    checkBeaconWake(dirX, dirZ);
  }

  // wingtip trail in fast flight
  if (d.speed > 52 && Math.random() < dt * 22) {
    const side = Math.random() < 0.5 ? -1 : 1;
    spawn("spark", d.x + Math.cos(d.heading) * side * 24, d.y + 2, d.z + Math.sin(d.heading) * side * 24,
      0, -1, 0, 0.5, 1.1);
  }

  // ground contact: nest landing, gentle touchdown, or a fall
  const ground = terrainHeight(d.x, d.z);
  if (d.y <= ground + 4.5) {
    const nestDist = Math.hypot(d.x - NEST.x, d.z - NEST.z);
    if (S.landing && nestDist < NEST.r && d.speed < 30) return winMission();
    if (d.speed >= 34 || d.vy < -17 || ground < 2) {
      return loseMission(ground < 2
        ? "The sea takes the ember down."
        : "You struck the mountainside too hard.");
    }
    // rough touchdown: bounce off with a heart lost
    d.y = ground + 26; d.speed = Math.max(24, d.speed); d.pitch = 0.3;
    hurt(1, S.landing ? "Too fast for the nest — circle and slow down!" : "A rough scrape on the rocks!");
  }
  // tower collision
  for (const t of TOWERS) {
    if (Math.hypot(d.x - t.x, d.z - t.z) < 21 && d.y < t.top + 12 && d.y > t.ground) {
      d.y = t.top + 30; d.speed = Math.max(26, d.speed);
      hurt(1, `You clipped ${t.name}!`);
    }
  }
}

function checkBeaconWake(dirX, dirZ) {
  const d = S.dragon;
  for (const i of S.mission.towers) {
    const t = TOWERS[i];
    if (t.lit) continue;
    const dx = t.x - d.x, dy = (t.top + 16) - d.y, dz = t.z - d.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 150) continue;
    const dot = (dx * dirX + dz * dirZ) / Math.max(1, Math.hypot(dx, dz));
    if (dot > 0.72 && Math.abs(dy) < 62) {
      t.lit = true; t.flame = 1;
      S.stats.beacons++;
      audio.beaconLit();
      burst("flame", t.x, t.top + 18, t.z, 46, 17, 1.15, 1.9, 15);
      burst("ember", t.x, t.top + 22, t.z, 30, 24, 1.7, 1.1, 19);
      const left = S.mission.towers.filter((j) => !TOWERS[j].lit).length;
      toast(left > 0
        ? `${t.name} wakes! ${left} beacon${left > 1 ? "s" : ""} still dark`
        : `${t.name} wakes! Every beacon burns — land on the nest crag`);
      updateTarget();
      recomputeScore();
    }
  }
}

function hurt(n, message) {
  if (S.invuln > 0 || S.state !== "fly") return;
  S.invuln = 1.4;
  S.hp -= n;
  S.shake = Math.max(S.shake, 0.8);
  audio.hit();
  burst("spark", S.dragon.x, S.dragon.y, S.dragon.z, 22, 15, 0.7, 1.8);
  if (S.hp <= 0) return loseMission("Too many wounds — the wings fold.");
  toast(message, 2.4);
}

function recomputeScore(final = false) {
  // hearts only count once the flight is over, so the HUD score starts at 0
  S.score = S.stats.beacons * 1000 + S.stats.nearMiss * 150
    + Math.round(S.stats.thermal) * 10 + S.stats.timeBonus
    + (final ? Math.max(0, S.hp) * 250 : 0);
}

function winMission() {
  S.stats.timeBonus = Math.max(0, Math.round((S.mission.par - S.elapsed) * 4));
  recomputeScore(true);
  audio.land();
  burst("ember", NEST.x, NEST.top + 26, NEST.z, 70, 30, 1.9, 2.0, 22);
  S.state = S.mission.id === 3 ? "campaign" : "win";
  S.endLine = S.mission.id === 3
    ? "Widowpeak to Shorewatch, every flame stands against the night."
    : `The ${S.mission.name} beacons burn behind you. The nest is warm.`;
}

function loseMission(line) {
  if (S.state !== "fly") return;
  S.endLine = line;
  S.stats.timeBonus = 0;
  recomputeScore(true);
  audio.crash();
  burst("flame", S.dragon.x, S.dragon.y, S.dragon.z, 60, 26, 1.4, 4.2, 8);
  S.state = "lose";
  S.shake = 1.2;
}

// --- ballistae ---------------------------------------------------------------
function stepBallistae(dt) {
  const active = BALLISTAE.slice(0, S.mission.ballistae);
  const d = S.dragon;
  for (const b of active) {
    b.cooldown -= dt;
    const dist = Math.hypot(d.x - b.x, d.z - b.z);
    if (b.cooldown <= 0 && dist < 780 && d.y > b.ground + 24) {
      b.cooldown = 3.4 + Math.random() * 1.8;
      const lead = dist / 118;
      const tx = d.x + Math.sin(d.heading) * d.speed * lead * 0.82 + (Math.random() - 0.5) * 34;
      const tz = d.z - Math.cos(d.heading) * d.speed * lead * 0.82 + (Math.random() - 0.5) * 34;
      const ty = d.y + d.vy * lead * 0.6 + (Math.random() - 0.5) * 22;
      const sx = b.x, sy = b.ground + 24, sz = b.z;
      const len = Math.hypot(tx - sx, ty - sy, tz - sz) || 1;
      S.bolts.push({
        x: sx, y: sy, z: sz,
        vx: (tx - sx) / len * 118, vy: (ty - sy) / len * 118 + 6, vz: (tz - sz) / len * 118,
        life: 7, counted: false,
      });
      audio.ballista();
      burst("smoke", sx, sy, sz, 6, 5, 0.9, 3.4, 4);
    }
  }
  for (let i = S.bolts.length - 1; i >= 0; i--) {
    const bolt = S.bolts[i];
    bolt.life -= dt;
    bolt.vy -= 13 * dt;
    bolt.x += bolt.vx * dt; bolt.y += bolt.vy * dt; bolt.z += bolt.vz * dt;
    const dist = Math.hypot(bolt.x - d.x, bolt.y - d.y, bolt.z - d.z);
    if (dist < 13) {
      S.bolts.splice(i, 1);
      hurt(1, "A ballista bolt tears your wing!");
      continue;
    }
    if (!bolt.counted && dist < 34) {
      bolt.counted = true;
      S.stats.nearMiss++;
      audio.nearMiss();
      toast("Near miss! +150", 1.5);
      recomputeScore();
    }
    if (bolt.life <= 0 || bolt.y < terrainHeight(bolt.x, bolt.z)) S.bolts.splice(i, 1);
  }
}

// --- ambient particles: volcano smoke, lit beacon flames ---------------------
function stepAmbient(dt) {
  if (Math.random() < dt * 14) {
    spawn("smoke", -980 + (Math.random() - 0.5) * 90, 712, -760 + (Math.random() - 0.5) * 90,
      7 + Math.random() * 6, 26 + Math.random() * 16, 3, 4.6, 9 + Math.random() * 8);
  }
  if (Math.random() < dt * 10) {
    spawn("ember", -980 + (Math.random() - 0.5) * 150, 700, -760 + (Math.random() - 0.5) * 150,
      (Math.random() - 0.5) * 12, 20 + Math.random() * 22, (Math.random() - 0.5) * 12, 2.2, 1.8);
  }
  for (const t of TOWERS) {
    if (!t.lit) continue;
    if (Math.random() < dt * 16) {
      spawn("flame", t.x + (Math.random() - 0.5) * 9, t.top + 17, t.z + (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 4, 13 + Math.random() * 10, (Math.random() - 0.5) * 4, 0.8, 1.7);
    }
    if (Math.random() < dt * 5) {
      spawn("ember", t.x, t.top + 24, t.z, (Math.random() - 0.5) * 9, 17, (Math.random() - 0.5) * 9, 1.8, 1.3);
    }
  }
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt;
    if (p.life <= 0) { S.particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.kind === "flame") { p.vy += 15 * dt; p.vx *= 0.965; p.vz *= 0.965; }
    if (p.kind === "smoke") { p.size += dt * 7; }
    p.depthHint = Math.hypot(p.x - S.cam.x, p.z - S.cam.z);
  }
}

// --- camera --------------------------------------------------------------------
function snapCamera() {
  const d = S.dragon;
  const back = 57, up = 15;
  S.cam.x = d.x - Math.sin(d.heading) * back;
  S.cam.z = d.z + Math.cos(d.heading) * back;
  S.cam.y = d.y + up;
  S.cam.heading = d.heading;
  S.cam.pitch = -0.10;
}
function stepCamera(dt) {
  const d = S.dragon;
  const back = 57 - clamp(d.speed - 36, 0, 40) * 0.2;
  const tx = d.x - Math.sin(d.heading) * back;
  const tz = d.z + Math.cos(d.heading) * back;
  const ty = d.y + 15 - d.pitch * 22;
  const k = 1 - Math.exp(-dt * 4.2);
  S.cam.x = lerp(S.cam.x, tx, k);
  S.cam.z = lerp(S.cam.z, tz, k);
  S.cam.y = lerp(S.cam.y, Math.max(ty, terrainHeight(tx, tz) + 13), k);
  let dh = d.heading - S.cam.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  S.cam.heading += dh * (1 - Math.exp(-dt * 3.6));
  S.cam.pitch = lerp(S.cam.pitch, -0.10 + d.pitch * 0.55, 1 - Math.exp(-dt * 3.2));
}

// --- title-screen autopilot: a slow majestic circuit of the volcano ---------
function stepTitle(dt) {
  const d = S.dragon;
  const a = S.time * 0.055 + 2.4;
  const cx = -520, cz = -260, r = 1180;
  d.x = cx + Math.cos(a) * r;
  d.z = cz + Math.sin(a) * r;
  d.y = 560 + Math.sin(S.time * 0.24) * 46;
  d.heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
  d.heading = Math.atan2(Math.cos(a + Math.PI / 2), -Math.sin(a + Math.PI / 2));
  d.bank = -0.34;
  d.pitch = Math.cos(S.time * 0.24) * 0.05;
  d.speed = 42;
  d.flapPhase += dt * (Math.sin(S.time * 0.5) > 0.25 ? 7.5 : 2.0);
  d.flapAmp = lerp(d.flapAmp, Math.sin(S.time * 0.5) > 0.25 ? 0.85 : 0.18, dt * 2.5);
  if (Math.random() < dt * 3) {
    spawn("ember", d.x, d.y - 2, d.z, (Math.random() - 0.5) * 6, -2, (Math.random() - 0.5) * 6, 1.6, 1.5);
  }
  // two beacons already burning for the title tableau
  TOWERS[3].lit = true; TOWERS[4].lit = true;
  // title camera sits closer and lower than the flight chase cam
  const back = 52;
  S.cam.x = d.x - Math.sin(d.heading) * back;
  S.cam.z = d.z + Math.cos(d.heading) * back;
  S.cam.y = d.y + 10;
  S.cam.heading = d.heading;
  S.cam.pitch = -0.06;
}

// --- main loop -------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  S.time += dt;
  S.shake = Math.max(0, S.shake - dt * 2.4);
  S.invuln = Math.max(0, S.invuln - dt);

  if (S.state === "title") stepTitle(dt);
  else if (S.state === "fly") {
    S.elapsed += dt;
    stepFlight(dt);
    stepBallistae(dt);
    stepCamera(dt);
    recomputeScore();
  } else if (S.state === "win" || S.state === "campaign" || S.state === "lose") {
    // gentle drift behind the end card
    S.dragon.flapPhase += dt * 2.4;
    S.dragon.flapAmp = lerp(S.dragon.flapAmp, 0.2, dt * 2);
    S.cam.heading += dt * 0.045;
  }
  stepAmbient(dt);
  audio.update(dt, S.dragon.speed, S.breathing && S.state === "fly", S.state === "fly" || S.state === "title");

  renderer.draw({
    cam: S.cam, dragon: S.dragon, time: S.time, sky: S.mission.sky,
    particles: S.particles, bolts: S.bolts,
    breathing: S.breathing && S.state === "fly",
    targetTower: S.state === "fly" && !S.landing ? S.target : null,
    landing: S.state === "fly" && S.landing,
    storms: S.mission.storms, shake: S.shake,
  });
  if (S.state === "title") drawTitle(ctx, W, H, S);
  else {
    drawHud(ctx, W, H, S);
    if (S.state === "pause") drawPause(ctx, W, H, S);
    if (S.state === "win" || S.state === "lose" || S.state === "campaign") drawEnd(ctx, W, H, S);
  }
}

resetMission(0);
S.state = "title";
requestAnimationFrame(frame);

// --- screenshot staging + playtest hooks (real gameplay states) ---------------
function stage(name) {
  if (name === "title") { S.state = "title"; return; }
  if (name === "cover") {
    // mid-breath diving on Shorewatch, sea and sunset beyond the tower
    startMission(0);
    const t = TOWERS[0];
    Object.assign(S.dragon, { x: t.x + 292, y: t.top + 62, z: t.z - 178, pitch: -0.12, bank: 0.14, speed: 37, flapPhase: 1.1, flapAmp: 0.9 });
    S.dragon.heading = Math.atan2(-292, -178);
    TOWERS[1].lit = true; TOWERS[2].lit = true;
    S.mission = { ...MISSIONS[0], towers: [1, 2, 0] };
    updateTarget();
    S.ember = 72; S.stamina = 64; S.elapsed = 96; S.stats.beacons = 2; S.stats.thermal = 18;
    S.breathing = true;
    keys.add("KeyF");
    snapCamera();
    S.toast = { text: "Shorewatch — breathe fire into the golden ring!", until: S.time + 30 };
    return;
  }
  if (name === "thermal") {
    startMission(1);
    Object.assign(S.dragon, { x: -380, y: 612, z: -160, heading: -0.78, pitch: 0.1, bank: -0.42, speed: 44, flapPhase: 2.4, flapAmp: 0.3 });
    TOWERS[3].lit = true;
    S.ember = 88; S.stamina = 92; S.elapsed = 132; S.stats.beacons = 1; S.stats.thermal = 41; S.stats.nearMiss = 2;
    updateTarget();
    snapCamera();
    S.toast = { text: "Riding the lava thermal — wings resting", until: S.time + 30 };
    return;
  }
  if (name === "landing") {
    startMission(2);
    for (const i of S.mission.towers) TOWERS[i].lit = true;
    S.stats.beacons = 4; S.stats.nearMiss = 3; S.stats.thermal = 57;
    updateTarget();
    Object.assign(S.dragon, { x: NEST.x - 205, y: NEST.top + 58, z: NEST.z + 150, heading: Math.atan2(205, -150), pitch: -0.12, bank: 0.26, speed: 26, flapPhase: 0.6, flapAmp: 0.95 });
    S.ember = 54; S.stamina = 38; S.elapsed = 288; S.hp = 4;
    snapCamera();
    S.toast = { text: "Every beacon burns — land on the nest crag", until: S.time + 30 };
    return;
  }
}
if (SHOT) {
  stage(SHOT);
  // let particles and flames build for a few frames before capture
  let n = 0;
  const warm = setInterval(() => { if (++n > 40) clearInterval(warm); }, 50);
}
window.__emberwing = {
  state: () => ({ state: S.state, mission: S.mission.id, hp: S.hp, score: S.score,
    lit: TOWERS.map((t) => t.lit), dragon: { ...S.dragon }, landing: S.landing }),
  start: (i) => startMission(i),
  stage,
  keys,
};
