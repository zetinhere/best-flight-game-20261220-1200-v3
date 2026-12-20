// Emberwing HUD: instruments a dragon would actually need — airspeed and
// altitude tapes, a compass ribbon, ember (fire) and wing-stamina bars,
// heart pips, a mission card, an isles minimap with every beacon lit or
// dark, and the title / pause / victory / fall screens. Canvas-drawn in
// a warm parchment-and-ember style so screenshots read as one game.

import { TOWERS, NEST, WORLD, terrainHeight } from "./world.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const INK = "#f6e3c2", DIM = "rgba(246,227,194,0.62)", EMBER = "#ffb257";
const PANEL = "rgba(24,12,34,0.62)", EDGE = "rgba(255,178,87,0.45)";

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.2; ctx.stroke();
}
function text(ctx, str, x, y, size, colour = INK, align = "left", weight = "") {
  ctx.font = `${weight} ${size}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(10,4,18,0.75)";
  ctx.fillText(str, x + 1.5, y + 1.5);
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, W, H, s) {
  const d = s.dragon;
  const knots = Math.round(d.speed * 1.944);
  const feet = Math.round(d.y * 3.281);
  const agl = Math.round((d.y - terrainHeight(d.x, d.z)) * 3.281);

  // compass ribbon, top centre
  const cw = 430, cx = W / 2 - cw / 2;
  panel(ctx, cx, 14, cw, 44);
  const headingDeg = ((d.heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx + 4, 16, cw - 8, 40, 8); ctx.clip();
  const pxPerDeg = 3.4;
  for (let deg = -70; deg <= 70; deg += 5) {
    const world = ((Math.round(headingDeg / 5) * 5 + deg) % 360 + 360) % 360;
    const x = W / 2 + (deg - (headingDeg % 5)) * pxPerDeg;
    const major = world % 45 === 0;
    ctx.strokeStyle = major ? EMBER : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x, major ? 36 : 30); ctx.stroke();
    if (major) {
      const label = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" }[world];
      text(ctx, label, x, 47, 15, EMBER, "center", "bold");
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 14); ctx.lineTo(W / 2 + 8, 14); ctx.lineTo(W / 2, 26); ctx.closePath();
  ctx.fillStyle = "#ffcf87"; ctx.fill();
  text(ctx, `${String(Math.round(headingDeg)).padStart(3, "0")}°`, W / 2 + cw / 2 - 38, 37, 17, INK, "center", "bold");

  // speed tape (left) + altitude tape (right)
  tape(ctx, 18, H / 2 - 150, 92, 300, knots, 0, 130, 10, "KT", "AIRSPEED",
    knots < 26 ? "#ff7a5c" : INK);
  tape(ctx, W - 110, H / 2 - 150, 92, 300, feet, 0, 4200, 500, "FT", "ALTITUDE", INK);
  text(ctx, `AGL ${agl} ft`, W - 64, H - 212, 15, agl < 180 ? "#ff7a5c" : DIM, "center", "bold");
  if (s.lift > 1.2) text(ctx, `▲ THERMAL +${s.lift.toFixed(0)}`, 64, H / 2 + 172, 15, "#ffd98a", "center", "bold");
  if (d.speed < 15 && s.state === "fly") {
    const blink = Math.sin(s.time * 9) > -0.2;
    if (blink) text(ctx, "STALL — DIVE OR FLAP", W / 2, 92, 24, "#ff8a66", "center", "bold");
  }

  // mission card, top-left
  panel(ctx, 18, 14, 318, 104);
  text(ctx, `MISSION ${s.mission.id} · ${s.mission.name.toUpperCase()}`, 34, 36, 16, EMBER, "left", "bold");
  const litCount = s.mission.towers.filter((i) => TOWERS[i].lit).length;
  text(ctx, s.landing
    ? "All beacons lit — land on the nest crag"
    : `Beacons lit  ${litCount} / ${s.mission.towers.length}`, 34, 62, 19, INK, "left", "bold");
  const mm = Math.floor(s.elapsed / 60), ss = Math.floor(s.elapsed % 60);
  text(ctx, `Time ${mm}:${String(ss).padStart(2, "0")}   Par ${Math.floor(s.mission.par / 60)}:${String(s.mission.par % 60).padStart(2, "0")}   Score ${s.score}`, 34, 90, 16, DIM);
  // hearts
  for (let i = 0; i < 5; i++) {
    const x = 40 + i * 30, y = 140;
    ctx.beginPath();
    ctx.moveTo(x, y + 8);
    ctx.bezierCurveTo(x - 13, y - 6, x - 5, y - 16, x, y - 6);
    ctx.bezierCurveTo(x + 5, y - 16, x + 13, y - 6, x, y + 8);
    ctx.fillStyle = i < s.hp ? "#ff6a4d" : "rgba(246,227,194,0.18)";
    ctx.fill();
  }

  // target guidance: name, distance, bearing arrow
  if (s.target) {
    const dx = s.target.x - d.x, dz = s.target.z - d.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const bearing = Math.atan2(dx, -dz);
    let rel = bearing - d.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    panel(ctx, W / 2 - 170, H - 64, 340, 48);
    ctx.save();
    ctx.translate(W / 2 - 128, H - 40);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10); ctx.closePath();
    ctx.fillStyle = s.landing ? "#8cffb4" : EMBER; ctx.fill();
    ctx.restore();
    text(ctx, `${s.targetName} · ${dist} m`, W / 2 - 104, H - 40, 20, INK, "left", "bold");
  }

  // ember + stamina bars, bottom-left
  bar(ctx, 18, H - 96, 250, 22, s.ember / 100, "#ff8c3a", "#ffd98a", "EMBER  (F breathe)");
  bar(ctx, 18, H - 64, 250, 22, s.stamina / 100, "#7ac7a8", "#c9f2dc", "WINGS  (SPACE flap)");

  drawMinimap(ctx, W - 196, H - 196, 178, s);

  if (s.toast && s.toast.until > s.time) {
    const a = clamp((s.toast.until - s.time) / 0.5, 0, 1);
    ctx.globalAlpha = a;
    panel(ctx, W / 2 - 300, 118, 600, 54);
    text(ctx, s.toast.text, W / 2, 146, 25, "#ffe2ae", "center", "bold");
    ctx.globalAlpha = 1;
  }
  if (s.hint && s.elapsed < 14 && s.state === "fly") {
    text(ctx, s.hint, W / 2, H - 92, 17, "rgba(246,227,194,0.85)", "center");
  }
}

function tape(ctx, x, y, w, h, value, lo, hi, step, unit, label, colour) {
  panel(ctx, x, y, w, h);
  text(ctx, label, x + w / 2, y + 18, 12, DIM, "center", "bold");
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 30, w - 6, h - 84, 6); ctx.clip();
  const span = hi - lo, view = span * 0.34;
  const pxPer = (h - 84) / view;
  const first = Math.floor((value - view / 2) / step) * step;
  for (let v = first; v <= value + view / 2; v += step) {
    if (v < lo || v > hi) continue;
    const yy = y + 30 + (h - 84) / 2 - (v - value) * pxPer;
    ctx.strokeStyle = DIM; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 10, yy); ctx.lineTo(x + 26, yy); ctx.stroke();
    text(ctx, String(v), x + w - 12, yy, 13, DIM, "right");
  }
  ctx.restore();
  const midY = y + 30 + (h - 84) / 2;
  ctx.beginPath();
  ctx.moveTo(x + 2, midY); ctx.lineTo(x + 16, midY - 8); ctx.lineTo(x + 16, midY + 8); ctx.closePath();
  ctx.fillStyle = EMBER; ctx.fill();
  panel(ctx, x + 8, y + h - 48, w - 16, 38, 7);
  text(ctx, `${value}`, x + w / 2 - 8, y + h - 29, 24, colour, "center", "bold");
  text(ctx, unit, x + w - 18, y + h - 29, 12, DIM, "center", "bold");
}

function bar(ctx, x, y, w, h, frac, colour, hot, label) {
  panel(ctx, x, y, w, h, 7);
  const fw = Math.max(0, (w - 8) * clamp(frac, 0, 1));
  if (fw > 2) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, colour); g.addColorStop(1, hot);
    ctx.beginPath(); ctx.roundRect(x + 4, y + 4, fw, h - 8, 5);
    ctx.fillStyle = g; ctx.fill();
  }
  text(ctx, label, x + 12, y + h / 2 + 0.5, 13, "#2a1408", "left", "bold");
  ctx.font = "bold 13px Georgia, serif";
  ctx.fillStyle = INK;
  ctx.fillText(label, x + 12, y + h / 2);
}

function drawMinimap(ctx, x, y, size, s) {
  panel(ctx, x, y, size, size, 12);
  const c = size / 2, scale = (size / 2 - 8) / WORLD.radius;
  const px = (wx) => x + c + wx * scale;
  const py = (wz) => y + c + wz * scale;
  // island silhouette
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    let r = WORLD.radius;
    for (let rr = WORLD.radius; rr > 200; rr -= 160) {
      if (terrainHeight(Math.cos(a) * rr, Math.sin(a) * rr) > 4) { r = rr; break; }
    }
    const X = px(Math.cos(a) * r), Y = py(Math.sin(a) * r);
    if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(92,74,66,0.85)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,178,87,0.35)"; ctx.stroke();
  // volcano + lava dot
  ctx.beginPath(); ctx.arc(px(WORLD.volcano.x), py(WORLD.volcano.z), 7, 0, Math.PI * 2);
  ctx.fillStyle = "#ff7a2e"; ctx.fill();
  text(ctx, "▲", px(WORLD.volcano.x), py(WORLD.volcano.z) - 13, 11, "#ffb257", "center");
  // towers
  for (const t of TOWERS) {
    const inMission = s.mission.towers.includes(TOWERS.indexOf(t));
    ctx.beginPath(); ctx.arc(px(t.x), py(t.z), inMission ? 5 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = t.lit ? "#ffd98a" : inMission ? "#ff9a4d" : "rgba(246,227,194,0.4)";
    ctx.fill();
    if (s.target === t) {
      ctx.beginPath(); ctx.arc(px(t.x), py(t.z), 9 + 2 * Math.sin(s.time * 4), 0, Math.PI * 2);
      ctx.strokeStyle = "#ffcf87"; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // nest
  ctx.beginPath(); ctx.arc(px(NEST.x), py(NEST.z), 5.5, 0, Math.PI * 2);
  ctx.fillStyle = s.landing ? "#8cffb4" : "rgba(180,220,190,0.65)"; ctx.fill();
  text(ctx, "NEST", px(NEST.x), py(NEST.z) + 15, 10, DIM, "center", "bold");
  text(ctx, "N", x + c, y + 13, 13, EMBER, "center", "bold");
  // dragon arrow
  const d = s.dragon;
  ctx.save();
  ctx.translate(px(d.x), py(d.z));
  ctx.rotate(d.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fillStyle = "#fff0d0"; ctx.fill();
  ctx.strokeStyle = "#8c2434"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}

// --- full screens ------------------------------------------------------------
export function drawTitle(ctx, W, H, s) {
  const grad = ctx.createLinearGradient(0, H * 0.52, 0, H);
  grad.addColorStop(0, "rgba(16,6,26,0)");
  grad.addColorStop(1, "rgba(16,6,26,0.88)");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text(ctx, "EMBERWING", W / 2, 118, 96, "#ffd98a", "center", "bold");
  text(ctx, "—  Wake the Beacons  —", W / 2, 182, 34, "#ffb257", "center", "italic");
  text(ctx, "You are the last ember dragon of the Ashen Isles. Dusk is falling,",
    W / 2, 232, 21, INK, "center");
  text(ctx, "the watch-towers are dark, and only dragonfire can wake them.",
    W / 2, 262, 21, INK, "center");
  const pulse = 0.72 + 0.28 * Math.sin(s.time * 3.4);
  ctx.globalAlpha = pulse;
  text(ctx, "Press ENTER or click to fly Mission 1 — First Embers", W / 2, H - 168, 27, "#ffe2ae", "center", "bold");
  ctx.globalAlpha = 1;
  panel(ctx, W / 2 - 430, H - 140, 860, 104);
  text(ctx, "A / D bank & turn   ·   W / S climb & dive   ·   SPACE flap   ·   F or mouse-hold breathe fire",
    W / 2, H - 112, 19, INK, "center");
  text(ctx, "Ride lava thermals to climb free. Dive to gain speed. Land slow on the nest crag.",
    W / 2, H - 80, 19, DIM, "center");
  text(ctx, "P pause · R restart · 1–3 mission · M mute · drag mouse to steer",
    W / 2, H - 50, 16, DIM, "center");
}

export function drawPause(ctx, W, H, s) {
  ctx.fillStyle = "rgba(14,6,24,0.62)"; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, H / 2 - 190, 660, 380, 16);
  text(ctx, "Wings folded — paused", W / 2, H / 2 - 128, 40, "#ffd98a", "center", "bold");
  text(ctx, `Mission ${s.mission.id} · ${s.mission.name}`, W / 2, H / 2 - 78, 22, EMBER, "center", "bold");
  const lines = [
    s.mission.brief,
    "",
    "A / D or ← →   bank and turn      W / S or ↑ ↓   climb and dive",
    "SPACE   flap (spends wing stamina)      F / hold mouse   breathe fire",
    "Drag mouse to steer · P resume · R restart · M mute",
    "",
    "Fire wakes a beacon only inside its golden ring.",
    "Ember refills over lava; stamina refills in a glide.",
  ];
  lines.forEach((line, i) => text(ctx, line, W / 2, H / 2 - 34 + i * 30, 18, i === 0 ? INK : DIM, "center"));
  text(ctx, "Press P or ENTER to fly on", W / 2, H / 2 + 148, 21, "#ffe2ae", "center", "bold");
}

export function drawEnd(ctx, W, H, s) {
  ctx.fillStyle = "rgba(14,6,24,0.55)"; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 360, H / 2 - 215, 720, 430, 16);
  const win = s.state === "win" || s.state === "campaign";
  text(ctx, s.state === "campaign" ? "THE ISLES BURN BRIGHT"
    : win ? "BEACONS WOKEN" : "THE DRAGON FALLS",
    W / 2, H / 2 - 150, 46, win ? "#ffd98a" : "#ff8a66", "center", "bold");
  text(ctx, s.endLine, W / 2, H / 2 - 98, 21, INK, "center");
  const mm = Math.floor(s.elapsed / 60), ss = Math.floor(s.elapsed % 60);
  const rows = [
    ["Beacons lit", `${s.stats.beacons} × 1000`, s.stats.beacons * 1000],
    ["Near misses", `${s.stats.nearMiss} × 150`, s.stats.nearMiss * 150],
    ["Thermal riding", `${Math.round(s.stats.thermal)} s × 10`, Math.round(s.stats.thermal) * 10],
    ["Hearts kept", `${Math.max(0, s.hp)} × 250`, Math.max(0, s.hp) * 250],
    ["Time bonus", `${mm}:${String(ss).padStart(2, "0")} vs par`, s.stats.timeBonus],
  ];
  rows.forEach(([label, detail, pts], i) => {
    const y = H / 2 - 48 + i * 36;
    text(ctx, label, W / 2 - 270, y, 20, DIM, "left");
    text(ctx, detail, W / 2 + 60, y, 20, DIM, "right");
    text(ctx, String(pts), W / 2 + 270, y, 20, INK, "right", "bold");
  });
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(W / 2 - 270, H / 2 + 138); ctx.lineTo(W / 2 + 270, H / 2 + 138); ctx.stroke();
  text(ctx, "SCORE", W / 2 - 270, H / 2 + 166, 22, EMBER, "left", "bold");
  text(ctx, String(s.score), W / 2 + 270, H / 2 + 166, 30, "#ffe2ae", "right", "bold");
  text(ctx, s.state === "campaign"
    ? "Every tower burns. Press ENTER to fly the vigil again"
    : win ? `Press ENTER for Mission ${s.mission.id + 1} · R to refly this one`
    : "Press ENTER or R to rise and try again",
    W / 2, H / 2 + 202 - 8, 19, DIM, "center");
}
