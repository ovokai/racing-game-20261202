// car.js — car physics, AI drivers and car-to-car collisions.
//
// Arcade handling on purpose: strong grip on asphalt, heavy drag on grass,
// steering that bites less the faster you go. One step function drives both
// the player car and the AI cars; the AI only differs in how its inputs are
// chosen (see aiDrive below).

(function () {
  'use strict';

  var MAX_SPEED = 430;        // px/s on asphalt (~265 km/h on the HUD)
  var MAX_REVERSE = 120;      // px/s
  var ACCEL = 300;            // px/s^2
  var BRAKE = 520;            // px/s^2
  var DRAG = 0.55;            // 1/s, asphalt rolling drag
  var GRASS_DRAG = 2.4;       // 1/s, grass drag
  var GRASS_MAX = 150;        // px/s cap on grass
  var CAR_RADIUS = 13;        // collision circle

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function makeCar(opts) {
    return {
      name: opts.name,
      color: opts.color,
      dark: opts.dark,
      number: opts.number,
      isPlayer: !!opts.isPlayer,
      skill: opts.skill || 1,
      x: 0, y: 0, angle: 0, speed: 0,
      steer: 0,
      trackIndex: 0,
      offTrack: false,
      lap: 1,
      progress: 0,            // total distance raced (lap-1)*length + along
      lapStartTime: 0,
      lastLapMs: 0,
      bestLapMs: 0,
      totalMs: 0,
      finished: false,
      finishMs: 0,
      checkpoints: 0,         // bitmask of checkpoints passed this lap
      wrongWay: false,
      wrongWaySince: 0,
      prevAlong: 0,
      aiOffset: opts.aiOffset || 0,
      aiWobble: Math.random() * Math.PI * 2
    };
  }

  // One physics step. input: {throttle 0..1, brake 0..1, steer -1..1}.
  function stepCar(car, input, dt, track) {
    var onGrass = car.offTrack;
    var maxSpeed = onGrass ? GRASS_MAX : MAX_SPEED;

    if (input.throttle > 0) {
      car.speed += ACCEL * input.throttle * dt;
    }
    if (input.brake > 0) {
      if (car.speed > 5) {
        car.speed -= BRAKE * input.brake * dt;
      } else {
        car.speed -= ACCEL * 0.55 * input.brake * dt; // reverse
      }
    }
    // Drag: light on asphalt, heavy on grass.
    var drag = onGrass ? GRASS_DRAG : DRAG;
    car.speed -= car.speed * drag * dt;
    car.speed = clamp(car.speed, -MAX_REVERSE, maxSpeed);

    // Steering: full lock at low speed, gentle at full speed.
    var speedFactor = clamp(Math.abs(car.speed) / 240, 0, 1);
    var steerAuthority = 2.9 - 1.9 * speedFactor; // rad/s at full lock
    var targetSteer = input.steer * steerAuthority;
    var steerRate = 9;
    car.steer += clamp(targetSteer - car.steer, -steerRate * dt, steerRate * dt);
    var dir = car.speed >= 0 ? 1 : -1;
    car.angle += car.steer * dir * dt;

    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;

    // Where am I on the track?
    var near = window.SunsetTrack.nearestSample(track, car.x, car.y, car.trackIndex);
    car.trackIndex = near.index;
    car.offTrack = near.dist > track.width / 2 + 4;
    return near;
  }

  // AI driver: chase a point ahead on the centreline, slow for corners,
  // ease off when another car is right in front.
  function aiDrive(car, track, dt, others, nowMs) {
    var look = 26 + Math.abs(car.speed) * 0.055;
    var ahead = window.SunsetTrack.pointAtDistance(
      track, track.cum[car.trackIndex] + look);
    // Lateral offset: each AI holds its own line, wobbling gently.
    var wobble = Math.sin(nowMs / 1400 + car.aiWobble) * 7;
    var lat = car.aiOffset + wobble;
    var nx = -Math.sin(ahead.angle);
    var ny = Math.cos(ahead.angle);
    var tx = ahead.x + nx * lat;
    var ty = ahead.y + ny * lat;

    var want = Math.atan2(ty - car.y, tx - car.x);
    var diff = angleDiff(want, car.angle);
    var steer = clamp(diff * 2.4, -1, 1);

    // Cornering speed: the sharper the bend ahead, the slower.
    var bend = window.SunsetTrack.bendAhead(track, car.trackIndex, 46);
    var cornerSpeed = MAX_SPEED * (1 - bend * 0.62) * car.skill;
    var targetSpeed = Math.max(150, cornerSpeed);

    // Lift off if a car is close ahead.
    for (var i = 0; i < others.length; i++) {
      var o = others[i];
      if (o === car) continue;
      var dx = o.x - car.x;
      var dy = o.y - car.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var aheadDot = (dx * Math.cos(car.angle) + dy * Math.sin(car.angle)) / (d || 1);
      if (d < 64 && aheadDot > 0.75) {
        targetSpeed = Math.min(targetSpeed, Math.max(120, o.speed * 0.94));
      }
    }

    var throttle = car.speed < targetSpeed ? 1 : 0;
    var brake = car.speed > targetSpeed + 26 ? 0.85 : 0;
    return { throttle: throttle, brake: brake, steer: steer };
  }

  // Simple circle push-apart so cars cannot drive through each other.
  function collideCars(cars) {
    for (var i = 0; i < cars.length; i++) {
      for (var j = i + 1; j < cars.length; j++) {
        var a = cars[i];
        var b = cars[j];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        var min = CAR_RADIUS * 2;
        if (d > 0.01 && d < min) {
          var push = (min - d) / 2;
          var ux = dx / d;
          var uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
          var avg = (a.speed + b.speed) / 2;
          a.speed = avg * 0.96;
          b.speed = avg * 0.96;
        }
      }
    }
  }

  window.SunsetCars = {
    MAX_SPEED: MAX_SPEED,
    CAR_RADIUS: CAR_RADIUS,
    makeCar: makeCar,
    stepCar: stepCar,
    aiDrive: aiDrive,
    collideCars: collideCars,
    clamp: clamp,
    angleDiff: angleDiff
  };
})();
