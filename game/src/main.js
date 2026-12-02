// main.js — Sunset Ridge Grand Prix: race state machine, input, lap logic,
// screenshots staging (?shot=) and autopilot playtest mode (?demo=1).

(function () {
  'use strict';

  var TOTAL_LAPS = 3;
  var CARS = window.SunsetCars;
  var TRACK = window.SunsetTrack;
  var RENDER = window.SunsetRender;
  var AUDIO = window.SunsetAudio;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var debugEl = document.getElementById('debug');
  var errors = [];

  window.addEventListener('error', function (e) {
    errors.push(String(e.message || e.error || 'unknown error'));
  });

  var track = TRACK.buildTrack();

  var race = {
    track: track,
    cars: [],
    state: 'menu',           // menu | countdown | racing | finished
    paused: false,
    muted: false,
    totalLaps: TOTAL_LAPS,
    elapsedMs: 0,
    countdownT: 0,
    countdownShown: '',
    message: '',
    messageColor: '#ffd34d',
    messageT: 0,
    topSpeed: 0,
    frozen: false,           // shot mode: render a staged frame, never advance
    demo: false,             // autopilot: the player car drives itself
    lastTs: 0,
    debugT: 0
  };

  var ROSTER = [
    { name: 'YOU', color: '#ff7a1a', dark: '#c85a10', number: 7, isPlayer: true, skill: 1, slot: 3 },
    { name: 'NOVA', color: '#2b6cff', dark: '#1d4fc0', number: 12, skill: 0.97, slot: 0, aiOffset: -14 },
    { name: 'JADE', color: '#22c55e', dark: '#15803d', number: 23, skill: 0.94, slot: 1, aiOffset: 12 },
    { name: 'VIOLET', color: '#a855f7', dark: '#7e22ce', number: 44, skill: 0.91, slot: 2, aiOffset: 6 }
  ];

  function resetRace() {
    race.cars = [];
    for (var i = 0; i < ROSTER.length; i++) {
      var def = ROSTER[i];
      var car = CARS.makeCar(def);
      var slot = TRACK.gridSlot(track, def.slot);
      car.x = slot.x;
      car.y = slot.y;
      car.angle = slot.angle;
      car.trackIndex = slot.index;
      car.prevAlong = track.cum[slot.index];
      var behind = 34 + Math.floor(def.slot / 2) * 44;
      car.raceDist = track.totalLength - behind;
      car.prevIndex = slot.index;
      race.cars.push(car);
    }
    race.elapsedMs = 0;
    race.topSpeed = 0;
    race.message = '';
    race.messageT = 0;
    race.paused = false;
  }

  function player() { return race.cars[0]; }

  function standings() {
    var arr = race.cars.slice();
    arr.sort(function (a, b) {
      var sa = a.finished ? 1e12 - a.finishMs : a.raceDist;
      var sb = b.finished ? 1e12 - b.finishMs : b.raceDist;
      return sb - sa;
    });
    return arr;
  }

  function positionLabel(car) {
    var order = standings();
    var pos = order.indexOf(car) + 1;
    var suf = pos === 1 ? 'st' : (pos === 2 ? 'nd' : (pos === 3 ? 'rd' : 'th'));
    return pos + suf + ' OF ' + race.cars.length;
  }

  race.standings = standings;
  race.positionLabel = positionLabel;

  // ---- input -------------------------------------------------------------
  var keys = {};
  var mouse = { down: false, x: 0, y: 0 };

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) {
      e.preventDefault();
    }
    keys[e.key] = true;
    if (e.key === 'Enter' && race.state === 'menu') startRace();
    if ((e.key === 'p' || e.key === 'P') && (race.state === 'racing' || race.state === 'countdown')) {
      race.paused = !race.paused;
    }
    if ((e.key === 'r' || e.key === 'R') && race.state !== 'menu') restart();
    if (e.key === 'm' || e.key === 'M') toggleMute();
  });
  window.addEventListener('keyup', function (e) { keys[e.key] = false; });

  function canvasPos(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (RENDER.W / r.width),
      y: (e.clientY - r.top) * (RENDER.H / r.height)
    };
  }

  canvas.addEventListener('mousedown', function (e) {
    AUDIO.unlock();
    var p = canvasPos(e);
    mouse.down = true;
    mouse.x = p.x;
    mouse.y = p.y;
    handleClick(p.x, p.y);
  });
  window.addEventListener('mouseup', function () { mouse.down = false; });
  canvas.addEventListener('mousemove', function (e) {
    var p = canvasPos(e);
    mouse.x = p.x;
    mouse.y = p.y;
  });

  function inRect(x, y, rx, ry, rw, rh) {
    return x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
  }

  function handleClick(x, y) {
    if (race.state === 'menu') {
      if (inRect(x, y, 520, 462, 240, 56)) startRace();
      return;
    }
    if (race.state === 'finished') {
      if (inRect(x, y, 520, 512, 240, 50)) restart();
      return;
    }
    if (inRect(x, y, 1150, 14, 114, 74)) race.paused = !race.paused;
  }

  function toggleMute() {
    race.muted = !race.muted;
    AUDIO.setMuted(race.muted);
  }

  function showMessage(text, color, seconds) {
    race.message = text;
    race.messageColor = color || '#ffd34d';
    race.messageT = seconds || 1.6;
  }

  function startRace() {
    resetRace();
    race.state = 'countdown';
    race.countdownT = 3.4;
    race.countdownShown = '';
    showMessage('3', '#ffffff', 99);
    AUDIO.unlock();
  }

  function restart() {
    race.state = 'menu';
    resetRace();
    if (race.demo) startRace();
  }

  // ---- race progress -----------------------------------------------------
  function updateCarProgress(car, dt, nowMs) {
    var prevIndex = car.prevIndex;
    var newIndex = car.trackIndex;
    var delta = TRACK.forwardDistance(track, prevIndex, newIndex);
    if (delta > track.totalLength / 2) delta -= track.totalLength;
    if (Math.abs(delta) > 60) delta = 0; // index jump (corner cut): no credit
    car.raceDist += delta;
    car.prevIndex = newIndex;

    // Wrong-way detection: sustained backwards progress at speed.
    if (delta < -0.3 && Math.abs(car.speed) > 40) {
      if (!car.wrongWay) { car.wrongWay = true; }
    } else if (delta >= 0) {
      car.wrongWay = false;
    }

    var lap = Math.floor(car.raceDist / track.totalLength) + 1;
    if (lap > car.lap) {
      car.lap = lap;
      var lapMs = race.elapsedMs - car.lapStartTime;
      car.lastLapMs = lapMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lapStartTime = race.elapsedMs;
      if (car.isPlayer) {
        if (lap > TOTAL_LAPS) {
          finishCar(car);
        } else {
          showMessage('LAP ' + lap, '#ffffff', 1.4);
          AUDIO.beep(880, 140, 0.12);
        }
      } else if (lap > TOTAL_LAPS) {
        finishCar(car);
      }
    }
    car.totalMs = race.elapsedMs;
  }

  function finishCar(car) {
    car.finished = true;
    car.finishMs = race.elapsedMs;
    if (car.isPlayer) {
      race.state = 'finished';
      AUDIO.engineOff();
      AUDIO.fanfare();
      var pos = standings().indexOf(car) + 1;
      showMessage(pos === 1 ? 'YOU WIN!' : 'FINISH!', '#ffd34d', 99);
    }
  }

  // ---- player input ------------------------------------------------------
  function playerInput() {
    var throttle = 0;
    var brake = 0;
    var steer = 0;
    if (keys['ArrowUp'] || keys['w'] || keys['W']) throttle = 1;
    if (keys['ArrowDown'] || keys['s'] || keys['S']) brake = 1;
    if (keys[' ']) brake = 1;
    if (keys['ArrowLeft'] || keys['a'] || keys['A']) steer -= 1;
    if (keys['ArrowRight'] || keys['d'] || keys['D']) steer += 1;
    // Mouse driving: hold to steer toward the pointer and accelerate.
    if (mouse.down && race.state === 'racing') {
      var p = player();
      var want = Math.atan2(mouse.y - p.y, mouse.x - p.x);
      var diff = CARS.angleDiff(want, p.angle);
      steer = CARS.clamp(diff * 2.2, -1, 1);
      throttle = 1;
    }
    return { throttle: throttle, brake: brake, steer: steer };
  }

  // ---- staged screenshot states ------------------------------------------
  // ?shot=start|cover|curve|finish — freeze a real render of the game in a
  // chosen moment. The state is built from the same race code as live play.
  function placeCarAt(car, distAlong, lateral, speed) {
    var p = TRACK.pointAtDistance(track, distAlong);
    var nx = -Math.sin(p.angle);
    var ny = Math.cos(p.angle);
    car.x = p.x + nx * lateral;
    car.y = p.y + ny * lateral;
    car.angle = p.angle;
    car.speed = speed;
    car.trackIndex = p.index;
    car.prevIndex = p.index;
    car.raceDist = distAlong;
    car.lap = Math.floor(distAlong / track.totalLength) + 1;
    car.lapStartTime = 0;
  }

  function applyShot(shot) {
    resetRace();
    var L = track.totalLength;
    race.frozen = true;
    if (shot === 'start') {
      race.state = 'racing';
      race.elapsedMs = 0;
      showMessage('GO!', '#7CFC66', 99);
    } else if (shot === 'cover') {
      race.state = 'racing';
      race.elapsedMs = 51234;
      placeCarAt(race.cars[0], L + L * 0.42, -12, 380);  // player, lap 2
      race.cars[0].lapStartTime = 32800;
      race.cars[0].bestLapMs = 18400;
      placeCarAt(race.cars[1], L + L * 0.46, 14, 372);
      placeCarAt(race.cars[2], L + L * 0.38, 10, 355);
      placeCarAt(race.cars[3], L + L * 0.30, -16, 340);
      race.topSpeed = 430;
    } else if (shot === 'curve') {
      race.state = 'racing';
      race.elapsedMs = 24800;
      placeCarAt(race.cars[0], L * 0.62, 16, 260);       // side by side in a corner
      race.cars[0].bestLapMs = 0;
      placeCarAt(race.cars[1], L * 0.625, -14, 262);
      placeCarAt(race.cars[2], L * 0.60, 8, 250);
      placeCarAt(race.cars[3], L * 0.57, -10, 244);
      race.topSpeed = 400;
    } else if (shot === 'finish') {
      race.state = 'finished';
      race.elapsedMs = 61400;
      var p = race.cars[0];
      p.finished = true;
      p.finishMs = 61400;
      p.bestLapMs = 18900;
      p.lap = 4;
      // Cars coast just past the checkered line as the results come up.
      placeCarAt(race.cars[0], 3 * L + 60, -10, 200);
      placeCarAt(race.cars[1], 3 * L + 10, 14, 190);
      placeCarAt(race.cars[2], 3 * L - 50, -14, 180);
      placeCarAt(race.cars[3], 3 * L - 120, 10, 170);
      race.cars[1].finished = true; race.cars[1].finishMs = 62800;
      race.cars[2].finished = true; race.cars[2].finishMs = 64100;
      race.cars[3].finished = true; race.cars[3].finishMs = 66300;
      race.topSpeed = 430;
      showMessage('YOU WIN!', '#ffd34d', 99);
    }
    RENDER.drawScene(ctx, race);
  }

  // ---- main loop ---------------------------------------------------------
  function frame(ts) {
    requestAnimationFrame(frame);
    var nowMs = ts || 0;
    var dt = race.lastTs ? (nowMs - race.lastTs) / 1000 : 0.016;
    race.lastTs = nowMs;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    if (race.frozen || race.paused) {
      RENDER.drawScene(ctx, race);
      return;
    }

    if (race.state === 'countdown') {
      race.countdownT -= dt;
      var n = Math.ceil(race.countdownT - 0.4);
      var label = race.countdownT <= 0.4 ? 'GO!' : String(n);
      if (label !== race.countdownShown) {
        race.countdownShown = label;
        showMessage(label, label === 'GO!' ? '#7CFC66' : '#ffffff', 99);
        AUDIO.beep(label === 'GO!' ? 1320 : 660, 160, 0.14);
      }
      if (race.countdownT <= 0) {
        race.state = 'racing';
        race.messageT = 0.9;
        race.elapsedMs = 0;
        for (var i = 0; i < race.cars.length; i++) race.cars[i].lapStartTime = 0;
      }
    } else if (race.state === 'racing') {
      race.elapsedMs += dt * 1000;
      if (race.messageT > 0) {
        race.messageT -= dt;
        if (race.messageT <= 0) race.message = '';
      }
      for (var c = 0; c < race.cars.length; c++) {
        var car = race.cars[c];
        var input;
        if (car.isPlayer) {
          input = race.demo ? CARS.aiDrive(car, track, dt, race.cars, nowMs) : playerInput();
        } else {
          input = CARS.aiDrive(car, track, dt, race.cars, nowMs);
        }
        if (!car.finished) {
          CARS.stepCar(car, input, dt, track);
          updateCarProgress(car, dt, nowMs);
        }
      }
      CARS.collideCars(race.cars);
      var pl = player();
      if (Math.abs(pl.speed) > race.topSpeed) race.topSpeed = Math.abs(pl.speed);
      AUDIO.engine(Math.min(1, Math.abs(pl.speed) / CARS.MAX_SPEED));
    }

    RENDER.drawScene(ctx, race);

    // Debug state for the headless playtest (read via --dump-dom).
    race.debugT += dt;
    if (race.debugT > 0.5) {
      race.debugT = 0;
      var st = {
        state: race.state,
        lap: player().lap,
        pos: positionLabel(player()),
        speedKmh: Math.round(Math.abs(player().speed) * 0.62),
        elapsedMs: Math.round(race.elapsedMs),
        raceDist: Math.round(player().raceDist),
        finished: player().finished,
        errors: errors
      };
      debugEl.textContent = JSON.stringify(st);
      window.__race = st;
    }
  }

  // ---- boot --------------------------------------------------------------
  resetRace();
  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  race.demo = params.get('demo') === '1';
  if (shot) {
    applyShot(shot);
  } else {
    if (race.demo) startRace();
    requestAnimationFrame(frame);
  }
  if (race.frozen) {
    // Keep one render loop ticking so the frozen frame stays painted.
    requestAnimationFrame(frame);
  }
})();
