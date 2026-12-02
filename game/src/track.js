// track.js — Sunset Ridge circuit: centreline, geometry helpers, decorations.
//
// The circuit is a closed loop built from control points with a Catmull-Rom
// spline. Everything downstream (cars, AI, lap counting, the minimap) works
// off the sampled centreline: an array of points with cumulative distance.

(function () {
  'use strict';

  // Control points of the circuit, clockwise on a 1280x720 field.
  // Start/finish sits on the long top straight (first point).
  var CONTROL_POINTS = [
    [300, 128], [560, 108], [820, 108], [1030, 140],
    [1135, 252], [1092, 382], [1152, 502], [1012, 592],
    [822, 562], [702, 632], [522, 622], [362, 562],
    [222, 612], [132, 482], [162, 332], [182, 202]
  ];

  var TRACK_WIDTH = 86;          // asphalt width in px
  var SAMPLES_PER_SEGMENT = 26;  // centreline resolution

  // Small deterministic PRNG (mulberry32) so decorations never move.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  // Sample the closed spline into a dense centreline.
  function buildCentreline() {
    var pts = [];
    var n = CONTROL_POINTS.length;
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL_POINTS[(i - 1 + n) % n];
      var p1 = CONTROL_POINTS[i];
      var p2 = CONTROL_POINTS[(i + 1) % n];
      var p3 = CONTROL_POINTS[(i + 2) % n];
      for (var s = 0; s < SAMPLES_PER_SEGMENT; s++) {
        pts.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
      }
    }
    return pts;
  }

  function buildTrack() {
    var points = buildCentreline();
    var count = points.length;
    var cum = new Array(count + 1);
    cum[0] = 0;
    for (var i = 0; i < count; i++) {
      var a = points[i];
      var b = points[(i + 1) % count];
      var dx = b[0] - a[0];
      var dy = b[1] - a[1];
      cum[i + 1] = cum[i] + Math.sqrt(dx * dx + dy * dy);
    }
    var totalLength = cum[count];

    // Unit tangent at every sample, for headings and the AI look-ahead.
    var tangents = new Array(count);
    for (var j = 0; j < count; j++) {
      var p = points[(j + 1) % count];
      var q = points[(j - 1 + count) % count];
      var tx = p[0] - q[0];
      var ty = p[1] - q[1];
      var len = Math.sqrt(tx * tx + ty * ty) || 1;
      tangents[j] = [tx / len, ty / len];
    }

    // Checkpoint sample indices: start + quarter / half / three-quarter.
    var checkpoints = [
      0,
      Math.floor(count * 0.25),
      Math.floor(count * 0.5),
      Math.floor(count * 0.75)
    ];

    var track = {
      points: points,
      count: count,
      cum: cum,
      totalLength: totalLength,
      tangents: tangents,
      checkpoints: checkpoints,
      width: TRACK_WIDTH,
      startIndex: 0
    };
    track.decorations = buildDecorations(track);
    return track;
  }

  // Distance from a point to the centreline near a hint index.
  // Searches a window around the hint first, then the whole loop if needed.
  function nearestSample(track, x, y, hint) {
    var pts = track.points;
    var count = track.count;
    var best = -1;
    var bestD2 = Infinity;
    function scan(from, to) {
      for (var k = from; k < to; k++) {
        var idx = ((k % count) + count) % count;
        var dx = pts[idx][0] - x;
        var dy = pts[idx][1] - y;
        var d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; best = idx; }
      }
    }
    if (typeof hint === 'number' && hint >= 0) {
      scan(hint - 48, hint + 49);
      if (bestD2 < (TRACK_WIDTH * 1.6) * (TRACK_WIDTH * 1.6)) {
        return { index: best, dist: Math.sqrt(bestD2) };
      }
    }
    best = -1; bestD2 = Infinity;
    scan(0, count);
    return { index: best, dist: Math.sqrt(bestD2) };
  }

  // Point + heading at a distance along the loop (wraps around).
  function pointAtDistance(track, d) {
    var total = track.totalLength;
    var dd = ((d % total) + total) % total;
    var cum = track.cum;
    var count = track.count;
    var lo = 0;
    var hi = count;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cum[mid + 1] < dd) lo = mid + 1; else hi = mid;
    }
    var i = Math.min(lo, count - 1);
    var segLen = cum[i + 1] - cum[i] || 1;
    var f = (dd - cum[i]) / segLen;
    var a = track.points[i];
    var b = track.points[(i + 1) % count];
    var x = a[0] + (b[0] - a[0]) * f;
    var y = a[1] + (b[1] - a[1]) * f;
    var t = track.tangents[i];
    return { x: x, y: y, angle: Math.atan2(t[1], t[0]), index: i };
  }

  // How sharply the track bends ahead of a sample: 0 = straight, 1 = hairpin.
  // The AI uses it to pick a cornering speed.
  function bendAhead(track, index, lookSamples) {
    var count = track.count;
    var a = track.tangents[index];
    var b = track.tangents[(index + lookSamples) % count];
    var dot = a[0] * b[0] + a[1] * b[1];
    if (dot > 1) dot = 1;
    if (dot < -1) dot = -1;
    return Math.acos(dot) / Math.PI; // 0..1
  }

  // Distance along the loop from sample i to sample j going forward.
  function forwardDistance(track, fromIndex, toIndex) {
    var count = track.count;
    var d = (toIndex - fromIndex + count) % count;
    var cum = track.cum;
    var start = cum[fromIndex];
    var end = cum[toIndex];
    var out = end - start;
    if (out < 0) out += track.totalLength;
    return out;
  }

  // Deterministic scenery: trees, tyre stacks and grandstand blocks placed
  // clear of the asphalt, plus a few grass patches. Seeded, so every run
  // and every screenshot shows the same circuit.
  function buildDecorations(track) {
    var rng = mulberry32(20261202);
    var trees = [];
    var tyres = [];
    var stands = [];
    var patches = [];
    var tries = 0;
    function clearOfTrack(x, y, margin) {
      var near = nearestSample(track, x, y, -1);
      return near.dist > track.width / 2 + margin;
    }
    while (trees.length < 46 && tries < 900) {
      tries++;
      var x = 30 + rng() * 1220;
      var y = 30 + rng() * 660;
      if (clearOfTrack(x, y, 26)) {
        trees.push({ x: x, y: y, r: 9 + rng() * 9, shade: rng() });
      }
    }
    tries = 0;
    while (tyres.length < 14 && tries < 500) {
      tries++;
      var tx = 30 + rng() * 1220;
      var ty = 30 + rng() * 660;
      if (clearOfTrack(tx, ty, 12)) {
        tyres.push({ x: tx, y: ty, n: 2 + Math.floor(rng() * 3) });
      }
    }
    tries = 0;
    while (patches.length < 10 && tries < 300) {
      tries++;
      var px = 40 + rng() * 1200;
      var py = 40 + rng() * 640;
      if (clearOfTrack(px, py, 40)) {
        patches.push({ x: px, y: py, rx: 26 + rng() * 46, ry: 16 + rng() * 26 });
      }
    }
    // Grandstands: two blocks hugging the outside of the main straight,
    // clear of the HUD panels (lap panel ends x=234, time panel spans 500-780).
    stands.push({ x: 300, y: 52, w: 150, h: 26, rows: 3 });
    stands.push({ x: 850, y: 52, w: 150, h: 26, rows: 3 });
    return { trees: trees, tyres: tyres, stands: stands, patches: patches };
  }

  // Grid slot for a car: two rows behind the start line, staggered.
  function gridSlot(track, slot) {
    var row = Math.floor(slot / 2);       // 0 = front row, 1 = back row
    var side = slot % 2 === 0 ? -1 : 1;   // left / right of centreline
    var behind = 34 + row * 44;
    var p = pointAtDistance(track, -behind);
    var nx = -Math.sin(p.angle);
    var ny = Math.cos(p.angle);
    return {
      x: p.x + nx * side * 20,
      y: p.y + ny * side * 20,
      angle: p.angle,
      index: p.index
    };
  }

  window.SunsetTrack = {
    buildTrack: buildTrack,
    nearestSample: nearestSample,
    pointAtDistance: pointAtDistance,
    bendAhead: bendAhead,
    forwardDistance: forwardDistance,
    gridSlot: gridSlot
  };
})();
