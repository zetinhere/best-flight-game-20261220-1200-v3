# Emberwing — Wake the Beacons

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/zetinhere/best-flight-game-20261220-1200-v3/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/zetinhere/best-flight-game-20261220-1200-v3/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A dragon flight game built for the
[make.fun best flight game bounty](https://make.fun/c/best-flight-game-20261220-1200).

You are the last ember dragon of the Ashen Isles — a volcanic archipelago
of basalt ridges, pine slopes, black-sand shores and one smoking
volcano, all of it falling into dusk. The eight watch-towers that guard
the isles have gone dark, and only dragonfire can wake them. There is
no engine and no throttle: you flap until your wings ache, glide to
rest them, dive to trade height for speed, and ride the lava thermals
boiling off the crater and the lava river to climb for free. Breathe
fire into a tower's golden ring to light its beacon, weave past
ballista bolts on the guarded coast, brave the storm cells at
nightfall — then come home slow and gentle onto the nest crag, because
a dragon who lands too fast does not land at all.

## Play

Serve `game/` with any static server, or run `node serve.ts` and open
http://localhost:8080. No build step, no network requests, no assets:
the isles, the dragon and every sound are procedural.

- **A / D or arrows** — bank and turn (drag the mouse to steer too)
- **W / S** — climb and dive; diving is how you buy speed
- **SPACE (hold)** — flap; spends wing stamina, which a glide restores
- **F or hold mouse** — breathe fire; spends ember, refilled over lava
- **P** pause · **R** restart · **1–3** pick mission · **M** mute

Three missions: *First Embers* (three shore beacons at dusk), *The
Ballista Coast* (three more behind ballista posts at last light), and
*Stormcrown Vigil* (four beacons through storm cells at nightfall).
Score comes from beacons lit, near misses, thermal riding, hearts kept
and beating par. The HUD keeps a compass ribbon, airspeed and altitude
tapes, ember and wing-stamina bars, a mission card, a target arrow and
an isles minimap with every beacon lit or dark.

## Layout

- `game/` — the playable game: `index.html`, `style.css`, and
  `src/` modules (`world.js` the isles and missions, `render.js` the
  software-3D painter and the dragon, `hud.js` instruments and
  screens, `audio.js` synthesised sound, `main.js` flight and rules)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit library, copied unchanged
- `screenshots/` — real renders of the game at 1280×720
- `serve.ts` — local static server for play-testing

MIT licensed; see `LICENSE`.
