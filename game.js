/* GenePool renderer + gardener UI. Core sim lives in core.js (GenePoolCore). */
(function () {
  'use strict';
  var C = window.GenePoolCore;
  var canvas = document.getElementById('pool');
  var ctx = canvas.getContext('2d');

  var world = C.createWorld((Math.random() * 1e9) | 0);
  var speed = 1;               // 0 = paused, 1/2/4
  var selected = null;         // inspected creature
  var spotlightOn = false;
  var homeZoom = window.innerWidth < window.innerHeight ? 1.45 : 1;
  var cam = { x: C.WORLD_W / 2, y: C.WORLD_H / 2, zoom: homeZoom };
  var ripples = [];
  var rainFx = 0;
  var lastStatsAt = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function view() {
    var base = Math.min(window.innerWidth / C.WORLD_W, window.innerHeight / C.WORLD_H);
    var scale = base * cam.zoom;
    return {
      scale: scale,
      ox: window.innerWidth / 2 - cam.x * scale,
      oy: window.innerHeight / 2 - cam.y * scale
    };
  }
  function toWorld(px, py) {
    var v = view();
    return { x: (px - v.ox) / v.scale, y: (py - v.oy) / v.scale };
  }

  // ---------- drawing ----------
  function drawCreature(c, t) {
    var g = c.genome;
    var L = 13 * g.size;                 // body half-length
    var Wd = 6.2 * g.size;
    var hue = g.hue;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);
    var sway = Math.sin(c.wiggle) * 0.35;
    // tail: tapered waving ribbon behind the body
    var tailLen = L * 1.15 * g.tail;
    ctx.beginPath();
    ctx.moveTo(-L * 0.7, 0);
    var segs = 5;
    for (var i = 1; i <= segs; i++) {
      var f = i / segs;
      ctx.lineTo(-L * 0.7 - tailLen * f, Math.sin(c.wiggle - f * 1.6) * 5 * f + sway * 6 * f);
    }
    ctx.strokeStyle = 'hsla(' + hue + ',70%,62%,0.75)';
    ctx.lineWidth = Math.max(1.2, Wd * 0.34 * (1 - 0.4));
    ctx.lineCap = 'round';
    ctx.stroke();
    // fins
    ctx.fillStyle = 'hsla(' + hue + ',75%,70%,0.55)';
    for (var k = 0; k < g.finCount; k++) {
      var fx = L * 0.55 - (k / Math.max(1, g.finCount - 1)) * L * 1.1;
      var side = k % 2 === 0 ? 1 : -1;
      var fl = Wd * 0.85 * g.finSpread;
      ctx.beginPath();
      ctx.moveTo(fx, side * Wd * 0.55);
      ctx.lineTo(fx - fl * 0.4, side * (Wd * 0.55 + fl));
      ctx.lineTo(fx - fl * 0.9, side * Wd * 0.4);
      ctx.closePath();
      ctx.fill();
    }
    // body
    var grad = ctx.createLinearGradient(0, -Wd, 0, Wd);
    grad.addColorStop(0, 'hsl(' + hue + ',72%,68%)');
    grad.addColorStop(0.55, 'hsl(' + hue + ',68%,55%)');
    grad.addColorStop(1, 'hsl(' + hue + ',60%,40%)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, L, Wd, 0, 0, Math.PI * 2);
    ctx.fill();
    // eye
    ctx.fillStyle = 'rgba(8,20,28,0.9)';
    ctx.beginPath();
    ctx.arc(L * 0.55, -Wd * 0.3, Math.max(1.1, g.size * 1.15), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // energy halo for the very hungry / very full
    if (c.energy < 22) {
      ctx.strokeStyle = 'rgba(255,120,120,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(c.x, c.y, L + 5 + Math.sin(t * 0.006) * 1.5, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function draw(t) {
    var v = view();
    // water
    var g = ctx.createLinearGradient(0, 0, 0, window.innerHeight);
    g.addColorStop(0, '#0d3742');
    g.addColorStop(0.5, '#0a2a38');
    g.addColorStop(1, '#061a28');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.save();
    ctx.translate(v.ox, v.oy);
    ctx.scale(v.scale, v.scale);
    // soft light shafts
    ctx.globalCompositeOperation = 'lighter';
    for (var s = 0; s < 3; s++) {
      var lx = 260 + s * 480 + Math.sin(t * 0.00016 + s * 2.1) * 60;
      var lg = ctx.createLinearGradient(lx, 0, lx + 130, C.WORLD_H);
      lg.addColorStop(0, 'rgba(140,220,255,0.055)');
      lg.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(lx, 0); ctx.lineTo(lx + 90, 0);
      ctx.lineTo(lx + 260, C.WORLD_H); ctx.lineTo(lx + 90, C.WORLD_H);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // pool floor glow
    var rg = ctx.createRadialGradient(C.WORLD_W / 2, C.WORLD_H * 0.42, 80, C.WORLD_W / 2, C.WORLD_H * 0.5, 900);
    rg.addColorStop(0, 'rgba(90,180,190,0.10)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
    // plankton
    ctx.fillStyle = 'rgba(190,255,214,0.85)';
    for (var i = 0; i < world.plankton.length; i++) {
      var p = world.plankton[i];
      var tw = 0.55 + 0.45 * Math.sin(t * 0.003 + p.x * 0.05 + p.y * 0.03);
      ctx.globalAlpha = 0.35 + 0.5 * tw;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // creatures
    for (var j = 0; j < world.creatures.length; j++) drawCreature(world.creatures[j], t);
    // selection / spotlight rings
    function ring(c, color, r) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6 / v.scale + 0.6;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + Math.sin(t * 0.005) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    var st = C.stats(world);
    if (spotlightOn && st.oldest) ring(st.oldest, 'rgba(255,214,140,0.8)', 26 * st.oldest.genome.size);
    if (selected && !selected.dead) ring(selected, 'rgba(255,255,255,0.85)', 24 * selected.genome.size);
    // ripples
    for (var r = ripples.length - 1; r >= 0; r--) {
      var rp = ripples[r];
      rp.r += 2.4; rp.a -= 0.016;
      if (rp.a <= 0) { ripples.splice(r, 1); continue; }
      ctx.strokeStyle = 'rgba(190,240,255,' + rp.a.toFixed(3) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2); ctx.stroke();
    }
    // rain streaks
    if (rainFx > 0) {
      ctx.strokeStyle = 'rgba(180,230,255,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (var q = 0; q < 40; q++) {
        var rx = (q * 173 + ((t * 0.9) % 173)) % C.WORLD_W;
        var ry = (q * 311 + ((t * 1.7) % 311)) % C.WORLD_H;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 16);
      }
      ctx.stroke();
      rainFx--;
    }
    ctx.restore();
    return st;
  }

  // ---------- HUD ----------
  var el = function (id) { return document.getElementById(id); };
  function fmt(n) { return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : '' + Math.round(n); }

  function updateStats(st) {
    el('statPop').textContent = st.population;
    el('statFood').textContent = st.plankton;
    el('statGen').textContent = st.maxGeneration;
    el('statLineages').textContent = st.lineageCount;
    el('statBirths').textContent = fmt(st.births);
    el('statDeaths').textContent = fmt(st.deaths);
    if (st.oldest) {
      el('statOldest').textContent = (st.oldest.age / 60).toFixed(0) + 's · gen ' + st.oldest.generation;
    }
    if (selected) {
      if (selected.dead || world.creatures.indexOf(selected) === -1) {
        selected = null;
        el('inspect').classList.add('hidden');
      } else {
        renderInspect(selected);
      }
    }
  }

  var brainCanvas = el('brain');
  var bctx = brainCanvas.getContext('2d');
  function renderInspect(c) {
    el('inspect').classList.remove('hidden');
    el('insTitle').textContent = 'Creature #' + c.id;
    el('insLineage').textContent = 'Lineage ' + c.lineage + ' · Generation ' + c.generation;
    el('insAge').textContent = (c.age / 60).toFixed(1) + 's';
    el('insEaten').textContent = c.eaten;
    el('insChildren').textContent = c.children;
    el('insBody').textContent =
      'size ' + c.genome.size.toFixed(2) + ' · fins ' + c.genome.finCount +
      ' · tail ' + c.genome.tail.toFixed(2) + ' · hue ' + Math.round(c.genome.hue) + '°';
    el('insEnergyFill').style.width = Math.min(100, c.energy / 2.4) + '%';
    el('insEnergyText').textContent = Math.round(c.energy) + ' energy';
    // brain mini-visualisation: inputs -> hidden -> outputs
    var W = brainCanvas.width, H = brainCanvas.height;
    bctx.clearRect(0, 0, W, H);
    var layers = [
      { n: C.INPUTS, vals: c.lastInputs, x: 26 },
      { n: C.HIDDEN, vals: c.lastHidden, x: W / 2 },
      { n: C.OUTPUTS, vals: c.lastOut, x: W - 26 }
    ];
    function pos(layer, i) {
      return { x: layer.x, y: 14 + (H - 28) * (layer.n === 1 ? 0.5 : i / (layer.n - 1)) };
    }
    var wts = c.genome.weights;
    function drawLinks(from, to, wAt) {
      for (var i = 0; i < from.n; i++) for (var j = 0; j < to.n; j++) {
        var wv = wAt(i, j);
        var a = Math.min(0.65, Math.abs(wv) * 0.3);
        if (a < 0.03) continue;
        var p1 = pos(from, i), p2 = pos(to, j);
        bctx.strokeStyle = wv >= 0 ? 'rgba(120,230,180,' + a + ')' : 'rgba(255,130,130,' + a + ')';
        bctx.lineWidth = 1;
        bctx.beginPath(); bctx.moveTo(p1.x, p1.y); bctx.lineTo(p2.x, p2.y); bctx.stroke();
      }
    }
    drawLinks(layers[0], layers[1], function (i, j) { return wts[i * C.HIDDEN + j]; });
    var base = C.INPUTS * C.HIDDEN + C.HIDDEN;
    drawLinks(layers[1], layers[2], function (i, j) { return wts[base + i * C.OUTPUTS + j]; });
    layers.forEach(function (layer) {
      for (var i = 0; i < layer.n; i++) {
        var p = pos(layer, i);
        var act = Math.max(-1, Math.min(1, layer.vals[i] || 0));
        var l = 30 + Math.abs(act) * 55;
        bctx.fillStyle = act >= 0 ? 'hsl(150,70%,' + l + '%)' : 'hsl(5,70%,' + l + '%)';
        bctx.beginPath(); bctx.arc(p.x, p.y, layer.n > 4 ? 4 : 6, 0, Math.PI * 2); bctx.fill();
      }
    });
  }

  // ---------- interaction ----------
  canvas.addEventListener('pointerdown', function (ev) {
    var pt = toWorld(ev.clientX, ev.clientY);
    // creature tap wins: inspect
    var best = null, bestD = 34 * 34;
    for (var i = 0; i < world.creatures.length; i++) {
      var c = world.creatures[i];
      var dx = c.x - pt.x, dy = c.y - pt.y, d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; best = c; }
    }
    if (best) {
      selected = best;
      renderInspect(best);
      return;
    }
    selected = null;
    el('inspect').classList.add('hidden');
    C.dropBloom(world, pt.x, pt.y, 26);
    ripples.push({ x: pt.x, y: pt.y, r: 4, a: 0.55 });
    blip();
  });

  function setSpeed(s, btn) {
    speed = s;
    document.querySelectorAll('[data-speed]').forEach(function (b) {
      b.classList.toggle('active', +b.getAttribute('data-speed') === s);
    });
  }
  document.querySelectorAll('[data-speed]').forEach(function (b) {
    b.addEventListener('click', function () { setSpeed(+b.getAttribute('data-speed')); });
  });
  el('btnRain').addEventListener('click', function () {
    C.rain(world, 70);
    rainFx = 26;
  });
  el('btnSpot').addEventListener('click', function () {
    spotlightOn = !spotlightOn;
    el('btnSpot').classList.toggle('active', spotlightOn);
    if (!spotlightOn) { cam.x = C.WORLD_W / 2; cam.y = C.WORLD_H / 2; cam.zoom = homeZoom; }
  });
  el('btnReseed').addEventListener('click', function () {
    world = C.createWorld((Math.random() * 1e9) | 0);
    selected = null;
    el('inspect').classList.add('hidden');
  });
  el('insClose').addEventListener('click', function () {
    selected = null;
    el('inspect').classList.add('hidden');
  });

  // ---------- ambient audio (off by default) ----------
  var audio = null;
  function ensureAudio() {
    if (audio) return audio;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    var ac = new AC();
    var master = ac.createGain(); master.gain.value = 0.0;
    var filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420; filt.Q.value = 0.6;
    filt.connect(master); master.connect(ac.destination);
    [110, 164.8, 220.5].forEach(function (f, i) {
      var o = ac.createOscillator();
      o.type = i === 2 ? 'triangle' : 'sine';
      o.frequency.value = f;
      o.detune.value = (i - 1) * 4;
      var og = ac.createGain(); og.gain.value = i === 2 ? 0.012 : 0.03;
      o.connect(og); og.connect(filt); o.start();
    });
    var lfo = ac.createOscillator(); lfo.frequency.value = 0.07;
    var lfoG = ac.createGain(); lfoG.gain.value = 110;
    lfo.connect(lfoG); lfoG.connect(filt.frequency); lfo.start();
    audio = { ac: ac, master: master };
    return audio;
  }
  function blip() {
    if (!audio) return;
    var ac = audio.ac, t = ac.currentTime;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(620 + Math.random() * 160, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.16);
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(audio.master);
    o.start(t); o.stop(t + 0.2);
  }
  el('btnSound').addEventListener('click', function () {
    var a = ensureAudio();
    if (!a) return;
    a.ac.resume();
    var on = a.master.gain.value < 0.01;
    a.master.gain.linearRampToValueAtTime(on ? 0.5 : 0.0, a.ac.currentTime + 0.8);
    el('btnSound').classList.toggle('active', on);
    el('btnSound').textContent = on ? 'Sound on' : 'Sound off';
  });

  // ---------- main loop ----------
  var acc = 0, last = performance.now();
  function frame(now) {
    var dt = Math.min(100, now - last); last = now;
    if (speed > 0) {
      acc += dt * speed;
      var stepMs = 1000 / 60;
      var n = 0;
      while (acc >= stepMs && n < 12) { C.step(world); acc -= stepMs; n++; }
      if (n === 12) acc = 0;
    }
    // camera: follow spotlight target or drift home
    var st = draw(now);
    if (spotlightOn && st.oldest) {
      cam.x += (st.oldest.x - cam.x) * 0.04;
      cam.y += (st.oldest.y - cam.y) * 0.04;
      cam.zoom += (1.5 - cam.zoom) * 0.03;
    }
    if (now - lastStatsAt > 240) { updateStats(st); lastStatsAt = now; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
