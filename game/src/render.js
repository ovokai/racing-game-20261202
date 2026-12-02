// render.js — everything the player sees: the circuit, the cars, the HUD,
// the menus. All drawing is plain Canvas 2D, no images, no network.

(function () {
  'use strict';

  var W = 1280;
  var H = 720;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function trackPath(ctx, track) {
    var pts = track.points;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  // Offset polyline: the track edge on one side, for the red/white curbs.
  function edgePoints(track, side) {
    var pts = track.points;
    var out = [];
    var half = track.width / 2;
    for (var i = 0; i < pts.length; i++) {
      var t = track.tangents[i];
      var nx = -t[1] * side;
      var ny = t[0] * side;
      out.push([pts[i][0] + nx * half, pts[i][1] + ny * half]);
    }
    return out;
  }

  function strokePolyline(ctx, pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close) ctx.closePath();
    ctx.stroke();
  }

  function drawGrass(ctx, track) {
    ctx.fillStyle = '#4c8a3f';
    ctx.fillRect(0, 0, W, H);
    // Mown patches for texture.
    ctx.fillStyle = '#558f46';
    var patches = track.decorations.patches;
    for (var i = 0; i < patches.length; i++) {
      var p = patches[i];
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grandstands outside the main straight.
    var stands = track.decorations.stands;
    for (var s = 0; s < stands.length; s++) {
      var st = stands[s];
      ctx.fillStyle = '#5d6675';
      roundRect(ctx, st.x - 4, st.y - 6, st.w + 8, st.h + 12, 5);
      ctx.fill();
      for (var r = 0; r < st.rows; r++) {
        ctx.fillStyle = r % 2 === 0 ? '#e8e4da' : '#c94f43';
        ctx.fillRect(st.x, st.y + r * 8, st.w, 7);
      }
    }
    // Tyre stacks.
    var tyres = track.decorations.tyres;
    for (var t = 0; t < tyres.length; t++) {
      var ty = tyres[t];
      for (var k = 0; k < ty.n; k++) {
        ctx.fillStyle = k % 2 === 0 ? '#22252b' : '#e8e8e8';
        ctx.beginPath();
        ctx.arc(ty.x + k * 4 - ty.n * 2, ty.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3a3e46';
        ctx.beginPath();
        ctx.arc(ty.x + k * 4 - ty.n * 2, ty.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawTrees(ctx, track) {
    var trees = track.decorations.trees;
    for (var i = 0; i < trees.length; i++) {
      var tr = trees[i];
      ctx.fillStyle = tr.shade > 0.5 ? '#2f6b2a' : '#3a7d33';
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.arc(tr.x - tr.r * 0.3, tr.y - tr.r * 0.3, tr.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTrack(ctx, track) {
    // Asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    trackPath(ctx, track);
    ctx.strokeStyle = '#3b3f47';
    ctx.lineWidth = track.width;
    ctx.stroke();
    // Outer edge line.
    trackPath(ctx, track);
    ctx.strokeStyle = '#f2f2f2';
    ctx.lineWidth = track.width + 4;
    ctx.stroke();
    trackPath(ctx, track);
    ctx.strokeStyle = '#3b3f47';
    ctx.lineWidth = track.width;
    ctx.stroke();
    // Red/white curbs on both edges.
    var sides = [1, -1];
    for (var s = 0; s < sides.length; s++) {
      var edge = edgePoints(track, sides[s]);
      ctx.setLineDash([26, 26]);
      ctx.strokeStyle = '#d63d2f';
      ctx.lineWidth = 7;
      strokePolyline(ctx, edge, true);
      ctx.setLineDash([26, 26]);
      ctx.lineDashOffset = 26;
      ctx.strokeStyle = '#f5f5f5';
      strokePolyline(ctx, edge, true);
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }
    // Centre dashes.
    trackPath(ctx, track);
    ctx.setLineDash([18, 26]);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
    drawStartLine(ctx, track);
  }

  // Checkered start/finish line across the asphalt at sample 0.
  function drawStartLine(ctx, track) {
    var p = track.points[0];
    var t = track.tangents[0];
    var nx = -t[1];
    var ny = t[0];
    var half = track.width / 2;
    var cols = 8;
    var rows = 2;
    var cellW = (track.width / cols);
    var cellH = 9;
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(Math.atan2(t[1], t[0]));
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
        ctx.fillRect(-half + c * cellW, -cellH + r * cellH, cellW, cellH);
      }
    }
    ctx.restore();
  }

  function drawCar(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    roundRect(ctx, -17, -10, 36, 22, 7);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#14161a';
    var wheels = [[-11, -12], [9, -12], [-11, 9], [9, 9]];
    for (var i = 0; i < wheels.length; i++) {
      roundRect(ctx, wheels[i][0], wheels[i][1], 9, 5, 2);
      ctx.fill();
    }
    // Body: nose, cockpit, rear wing.
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(10, -7);
    ctx.lineTo(-12, -8);
    ctx.lineTo(-15, -5);
    ctx.lineTo(-15, 5);
    ctx.lineTo(-12, 8);
    ctx.lineTo(10, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = car.dark;
    roundRect(ctx, -17, -9, 6, 18, 2);
    ctx.fill();
    ctx.fillStyle = '#20242b';
    roundRect(ctx, -2, -5, 9, 10, 4);
    ctx.fill();
    ctx.fillStyle = '#9fd8ff';
    roundRect(ctx, 0, -3.5, 5, 7, 3);
    ctx.fill();
    // Number on the nose.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 8, 0);
    ctx.restore();
    // Off-track dust puff.
    if (car.offTrack && Math.abs(car.speed) > 60) {
      ctx.fillStyle = 'rgba(190,170,130,0.5)';
      ctx.beginPath();
      ctx.arc(car.x - Math.cos(car.angle) * 16, car.y - Math.sin(car.angle) * 16, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function fmtTime(ms) {
    if (!ms || ms <= 0) return '--:--.-';
    var total = Math.floor(ms / 1000);
    var m = Math.floor(total / 60);
    var s = total % 60;
    var d = Math.floor((ms % 1000) / 100);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + d;
  }

  function panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(12,16,22,0.72)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHud(ctx, race) {
    var player = race.cars[0];
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap + position.
    panel(ctx, 16, 14, 218, 74);
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP ' + Math.min(player.lap, race.totalLaps) + '/' + race.totalLaps, 30, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(race.positionLabel(player), 30, 72);
    // Top-centre: race time + best lap.
    panel(ctx, 500, 14, 280, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fmtTime(race.elapsedMs), 640, 44);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = '16px Arial, sans-serif';
    ctx.fillText('BEST LAP  ' + fmtTime(player.bestLapMs), 640, 70);
    // Top-right: pause button + sound state.
    panel(ctx, 1150, 14, 114, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(race.paused ? '▶ RESUME' : '❚❚ PAUSE', 1207, 48);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText(race.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', 1207, 70);
    // Bottom-right: speed.
    var kmh = Math.round(Math.abs(player.speed) * 0.62);
    panel(ctx, 1060, 600, 204, 104);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), 1224, 656);
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText('km/h', 1252, 656);
    ctx.textAlign = 'left';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillStyle = '#9fb4c8';
    ctx.fillText(player.offTrack ? 'OFF TRACK — GRASS' : 'ON TRACK', 1074, 690);
    // Speed bar.
    var frac = Math.min(1, Math.abs(player.speed) / window.SunsetCars.MAX_SPEED);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 1074, 664, 176, 8, 4);
    ctx.fill();
    ctx.fillStyle = frac > 0.85 ? '#e5484d' : '#ffd34d';
    roundRect(ctx, 1074, 664, 176 * frac, 8, 4);
    ctx.fill();
    // Bottom-left: minimap.
    drawMinimap(ctx, race);
    // Position tower, right edge.
    var order = race.standings();
    panel(ctx, 1150, 110, 114, 30 + order.length * 26);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STANDINGS', 1162, 130);
    for (var i = 0; i < order.length; i++) {
      var c = order[i];
      ctx.fillStyle = c.isPlayer ? '#ffd34d' : '#ffffff';
      ctx.font = (c.isPlayer ? 'bold ' : '') + '16px Arial, sans-serif';
      ctx.fillText((i + 1) + '  ' + c.name, 1162, 154 + i * 26);
    }
    // Centre messages (not over the results panel).
    if (race.message && race.state !== 'finished') {
      ctx.font = 'bold 44px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(12,16,22,0.55)';
      var mw = ctx.measureText(race.message).width + 48;
      roundRect(ctx, 640 - mw / 2, 250, mw, 66, 12);
      ctx.fill();
      ctx.fillStyle = race.messageColor || '#ffd34d';
      ctx.fillText(race.message, 640, 296);
    }
    if (player.wrongWay && race.state === 'racing') {
      ctx.font = 'bold 30px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5a4d';
      ctx.fillText('⚠ WRONG WAY ⚠', 640, 360);
    }
  }

  function drawMinimap(ctx, race) {
    var track = race.track;
    var x0 = 28, y0 = 596, w = 168, h = 96;
    panel(ctx, 16, 584, 192, 120);
    var sx = w / W;
    var sy = h / H;
    ctx.save();
    ctx.translate(x0, y0);
    ctx.scale(sx, sy);
    ctx.beginPath();
    var pts = track.points;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.strokeStyle = '#c8cdd4';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = '#3b3f47';
    ctx.lineWidth = 6;
    ctx.stroke();
    for (var c = 0; c < race.cars.length; c++) {
      var car = race.cars[c];
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(car.x, car.y, car.isPlayer ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#9fb4c8';
    ctx.font = '13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SUNSET RIDGE', 30, 698);
  }

  function drawMenu(ctx, race) {
    ctx.fillStyle = 'rgba(10,14,20,0.62)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 340, 130, 600, 420);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText('SUNSET RIDGE', 640, 200);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText('GRAND PRIX', 640, 240);
    ctx.fillStyle = '#c8d4de';
    ctx.font = '19px Arial, sans-serif';
    ctx.fillText('3 laps · 4 cars · one sunset circuit', 640, 282);
    ctx.fillText('Beat the pack to the checkered line.', 640, 310);
    ctx.fillStyle = '#ffffff';
    ctx.font = '17px Arial, sans-serif';
    ctx.fillText('↑ / W  accelerate      ↓ / S  brake', 640, 356);
    ctx.fillText('← → / A D  steer      SPACE  brake', 640, 382);
    ctx.fillText('Mouse: hold to drive toward the pointer', 640, 408);
    ctx.fillText('P pause · R restart · M sound', 640, 434);
    // Start button.
    ctx.fillStyle = '#ffd34d';
    roundRect(ctx, 520, 462, 240, 56, 12);
    ctx.fill();
    ctx.fillStyle = '#1a1d22';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('▶  START RACE', 640, 499);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText('or press ENTER', 640, 540);
  }

  function drawResults(ctx, race) {
    ctx.fillStyle = 'rgba(10,14,20,0.55)';
    ctx.fillRect(0, 0, W, H);
    var order = race.standings();
    var player = race.cars[0];
    var pos = order.indexOf(player) + 1;
    panel(ctx, 380, 120, 520, 460);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.fillText('RACE COMPLETE', 640, 178);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px Arial, sans-serif';
    var suffix = pos === 1 ? 'st' : (pos === 2 ? 'nd' : (pos === 3 ? 'rd' : 'th'));
    ctx.fillText(pos + suffix + ' PLACE', 640, 252);
    ctx.font = '22px Arial, sans-serif';
    ctx.fillStyle = '#c8d4de';
    ctx.fillText('Total time   ' + fmtTime(player.finishMs), 640, 300);
    ctx.fillText('Best lap   ' + fmtTime(player.bestLapMs), 640, 332);
    ctx.fillText('Top speed   ' + Math.round(race.topSpeed * 0.62) + ' km/h', 640, 364);
    for (var i = 0; i < order.length; i++) {
      var c = order[i];
      ctx.fillStyle = c.isPlayer ? '#ffd34d' : '#ffffff';
      ctx.font = (c.isPlayer ? 'bold ' : '') + '18px Arial, sans-serif';
      ctx.fillText((i + 1) + '.  ' + c.name + '   ' + fmtTime(c.finishMs || c.totalMs), 640, 404 + i * 26);
    }
    ctx.fillStyle = '#ffd34d';
    roundRect(ctx, 520, 512, 240, 50, 12);
    ctx.fill();
    ctx.fillStyle = '#1a1d22';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('↻  RACE AGAIN', 640, 545);
  }

  function drawScene(ctx, race) {
    drawGrass(ctx, race.track);
    drawTrack(ctx, race.track);
    drawTrees(ctx, race.track);
    for (var i = 0; i < race.cars.length; i++) drawCar(ctx, race.cars[i]);
    if (race.state === 'menu') {
      drawMenu(ctx, race);
    } else if (race.state === 'finished') {
      drawHud(ctx, race);
      drawResults(ctx, race);
    } else {
      drawHud(ctx, race);
    }
  }

  window.SunsetRender = {
    W: W,
    H: H,
    fmtTime: fmtTime,
    drawScene: drawScene
  };
})();
