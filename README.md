[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/ovokai/racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/ovokai/racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Sunset Ridge Grand Prix

A tiny top-down racing game: 3 laps, 4 cars, one sunset circuit. Drive the
orange #7 car, beat NOVA, JADE and VIOLET to the checkered line.

## How to play

Open `game/index.html` in a desktop browser — no install, no network, no
server needed. Or serve `game/` with any static server.

- **↑ / W** accelerate · **↓ / S** brake · **← → / A D** steer · **SPACE** brake
- **Mouse:** hold the button and the car steers toward the pointer
- **P** pause · **R** restart · **M** sound on/off · **ENTER** start

The HUD shows the lap counter (LAP 1/3), your position, race time, best lap,
a live speed readout in km/h, a standings tower and a minimap. The checkered
start/finish line counts a lap only after a full loop; cut a corner and the
grass slows you down instead. Three AI drivers race their own lines, brake
for corners and lift off in traffic.

## Files

- `main.ts` — the entry program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` (Node 22, standard library only)
- `game/` — the playable game: `index.html` plus `src/track.js` (circuit),
  `src/car.js` (physics + AI), `src/render.js` (canvas drawing + HUD),
  `src/audio.js` (synthesized engine sound) and `src/main.js` (race logic)
- `screenshots/` — four real renders of the game running in headless Chrome
- `vendor/makefun-game.ts` — make.fun's dossier library, copied from the kit

## Screenshots

1. Mid-race, lap 2 — the cover
2. The start grid at the green light
3. A three-wide fight through the bottom corner
4. The results screen after the checkered flag
