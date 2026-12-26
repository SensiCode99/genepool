/* GenePool core simulation.
 * DOM-free. Creatures run small feedforward neural brains; a genetic
 * algorithm (energy-gated reproduction + mutation) evolves the pool.
 * Loaded by index.html (inlined) and by the headless tests (require).
 */
(function (global) {
  'use strict';

  // ---------- seeded RNG (mulberry32) ----------
  function makeRng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- constants ----------
  var WORLD_W = 1600;
  var WORLD_H = 1000;
  var INPUTS = 9;    // food dx,dy,dist | neighbour dx,dy,dist | energy | wall | bias
  var HIDDEN = 8;
  var OUTPUTS = 2;   // turn, thrust
  var N_WEIGHTS = INPUTS * HIDDEN + HIDDEN + HIDDEN * OUTPUTS + OUTPUTS; // 98

  var START_POP = 120;
  var MAX_POP = 280;
  var MAX_PLANKTON = 900;
  var PLANKTON_START = 420;
  var PLANKTON_REGROW = 3;        // new motes per tick (while under target)
  var PLANKTON_TARGET = 520;
  var FOOD_ENERGY = 26;
  var START_ENERGY = 55;
  var REPRO_ENERGY = 120;         // reproduce above this
  var REPRO_COST = 55;            // parent pays this; child starts with it
  var MAX_AGE = 60 * 240;         // ticks; old age death (returns food too)

  // body gene ranges
  var GENE = {
    size:      [0.55, 1.7],
    finCount:  [2, 6],
    hue:       [0, 360],
    tail:      [0.5, 1.9],
    finSpread: [0.5, 1.4]
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  // ---------- genome ----------
  function randomGenome(rng) {
    var w = new Float32Array(N_WEIGHTS);
    for (var i = 0; i < N_WEIGHTS; i++) w[i] = (rng() * 2 - 1) * 1.4;
    return {
      weights: w,
      size: GENE.size[0] + rng() * (GENE.size[1] - GENE.size[0]),
      finCount: Math.round(GENE.finCount[0] + rng() * (GENE.finCount[1] - GENE.finCount[0])),
      hue: rng() * 360,
      tail: GENE.tail[0] + rng() * (GENE.tail[1] - GENE.tail[0]),
      finSpread: GENE.finSpread[0] + rng() * (GENE.finSpread[1] - GENE.finSpread[0])
    };
  }

  function gauss(rng) {
    // Box-Muller, uses the seeded rng only.
    var u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  var MUT_RATE = 0.12;      // chance per weight
  var MUT_SCALE = 0.35;
  var BODY_MUT = 0.10;

  function mutateGenome(parent, rng) {
    var w = new Float32Array(parent.weights);
    for (var i = 0; i < w.length; i++) {
      if (rng() < MUT_RATE) w[i] = clamp(w[i] + gauss(rng) * MUT_SCALE, -4, 4);
    }
    function body(v, range, scale) {
      var nv = v + gauss(rng) * scale * (range[1] - range[0]) * BODY_MUT * 3;
      return clamp(nv, range[0], range[1]);
    }
    var hue = parent.hue + gauss(rng) * 9;           // slow lineage drift
    hue = ((hue % 360) + 360) % 360;
    var fin = parent.finCount;
    if (rng() < 0.06) fin += rng() < 0.5 ? -1 : 1;
    fin = Math.round(clamp(fin, GENE.finCount[0], GENE.finCount[1]));
    return {
      weights: w,
      size: body(parent.size, GENE.size, 1),
      finCount: fin,
      hue: hue,
      tail: body(parent.tail, GENE.tail, 1),
      finSpread: body(parent.finSpread, GENE.finSpread, 1)
    };
  }

  // ---------- brain ----------
  function brainForward(genome, inputs, out) {
    var w = genome.weights;
    var hidden = brainForward._h || (brainForward._h = new Float32Array(HIDDEN));
    var i, j, s;
    for (j = 0; j < HIDDEN; j++) {
      s = w[INPUTS * HIDDEN + j];
      for (i = 0; i < INPUTS; i++) s += inputs[i] * w[i * HIDDEN + j];
      hidden[j] = Math.tanh(s);
    }
    var base = INPUTS * HIDDEN + HIDDEN;
    for (j = 0; j < OUTPUTS; j++) {
      s = w[base + HIDDEN * OUTPUTS + j];
      for (i = 0; i < HIDDEN; i++) s += hidden[i] * w[base + i * OUTPUTS + j];
      out[j] = Math.tanh(s);
    }
    return out;
  }

  // ---------- world ----------
  function makePlankton(rng) {
    return { x: rng() * WORLD_W, y: rng() * WORLD_H, drift: rng() * Math.PI * 2 };
  }

  function createWorld(seed) {
    var rng = makeRng(seed);
    var world = {
      rng: rng,
      tick: 0,
      creatures: [],
      plankton: [],
      nextId: 1,
      nextLineage: 1,
      births: 0,
      deaths: 0,
      maxGeneration: 0,
      totalEaten: 0
    };
    for (var i = 0; i < PLANKTON_START; i++) world.plankton.push(makePlankton(rng));
    for (var j = 0; j < START_POP; j++) {
      world.creatures.push(spawnCreature(world, randomGenome(rng), null));
    }
    return world;
  }

  function spawnCreature(world, genome, parent) {
    var rng = world.rng;
    var c = {
      id: world.nextId++,
      lineage: parent ? parent.lineage : world.nextLineage++,
      genome: genome,
      x: parent ? parent.x + (rng() * 30 - 15) : rng() * WORLD_W,
      y: parent ? parent.y + (rng() * 30 - 15) : rng() * WORLD_H,
      angle: rng() * Math.PI * 2,
      energy: parent ? REPRO_COST : START_ENERGY,
      age: 0,
      generation: parent ? parent.generation + 1 : 0,
      eaten: 0,
      children: 0,
      lastInputs: new Float32Array(INPUTS),
      lastHidden: new Float32Array(HIDDEN),
      lastOut: new Float32Array(2),
      wiggle: rng() * Math.PI * 2,
      dead: false
    };
    c.x = clamp(c.x, 10, WORLD_W - 10);
    c.y = clamp(c.y, 10, WORLD_H - 10);
    if (c.generation > world.maxGeneration) world.maxGeneration = c.generation;
    return c;
  }

  function sense(world, c) {
    var inp = c.lastInputs;
    var i, dx, dy, d2;
    // nearest plankton
    var bestF = Infinity, fx = 0, fy = 0;
    for (i = 0; i < world.plankton.length; i++) {
      var p = world.plankton[i];
      dx = p.x - c.x; dy = p.y - c.y; d2 = dx * dx + dy * dy;
      if (d2 < bestF) { bestF = d2; fx = dx; fy = dy; }
    }
    var fd = Math.sqrt(bestF) || 1;
    inp[0] = fd > 0 ? fx / fd : 0;
    inp[1] = fd > 0 ? fy / fd : 0;
    inp[2] = clamp(1 - fd / 420, 0, 1);
    // nearest neighbour
    var bestN = Infinity, nx = 0, ny = 0;
    for (i = 0; i < world.creatures.length; i++) {
      var o = world.creatures[i];
      if (o === c || o.dead) continue;
      dx = o.x - c.x; dy = o.y - c.y; d2 = dx * dx + dy * dy;
      if (d2 < bestN) { bestN = d2; nx = dx; ny = dy; }
    }
    var nd = Math.sqrt(bestN) || 1;
    inp[3] = bestN === Infinity ? 0 : nx / nd;
    inp[4] = bestN === Infinity ? 0 : ny / nd;
    inp[5] = bestN === Infinity ? 0 : clamp(1 - nd / 300, 0, 1);
    // own state
    inp[6] = clamp(c.energy / REPRO_ENERGY, 0, 1.4);
    var wallD = Math.min(c.x, WORLD_W - c.x, c.y, WORLD_H - c.y);
    inp[7] = clamp(wallD / 160, 0, 1);
    inp[8] = 1; // bias
    return inp;
  }

  function stepCreature(world, c) {
    var inp = sense(world, c);
    var out = brainForward(c.genome, inp, c.lastOut);
    // stash hidden activations for the inspect view
    var w = c.genome.weights, i, j, s;
    for (j = 0; j < HIDDEN; j++) {
      s = w[INPUTS * HIDDEN + j];
      for (i = 0; i < INPUTS; i++) s += inp[i] * w[i * HIDDEN + j];
      c.lastHidden[j] = Math.tanh(s);
    }
    var turn = out[0];
    var thrust = (out[1] + 1) / 2;               // 0..1
    var maxSpeed = 2.6 / Math.sqrt(c.genome.size);
    var speed = 0.35 + thrust * maxSpeed;
    c.angle += turn * 0.16;
    c.x += Math.cos(c.angle) * speed;
    c.y += Math.sin(c.angle) * speed;
    // soft wall turn-in
    if (c.x < 24) c.angle = steerToward(c.angle, 0);
    if (c.x > WORLD_W - 24) c.angle = steerToward(c.angle, Math.PI);
    if (c.y < 24) c.angle = steerToward(c.angle, Math.PI / 2);
    if (c.y > WORLD_H - 24) c.angle = steerToward(c.angle, -Math.PI / 2);
    c.x = clamp(c.x, 6, WORLD_W - 6);
    c.y = clamp(c.y, 6, WORLD_H - 6);
    c.wiggle += 0.25 + speed * 0.22;
    // metabolic cost: bigger bodies and harder swimming cost more
    var cost = 0.055 + c.genome.size * 0.028 + thrust * thrust * 0.075;
    c.energy -= cost;
    c.age++;
    // eat
    var eatR = 10 + c.genome.size * 9;
    for (var k = world.plankton.length - 1; k >= 0; k--) {
      var p = world.plankton[k];
      var dx = p.x - c.x, dy = p.y - c.y;
      if (dx * dx + dy * dy < eatR * eatR) {
        world.plankton.splice(k, 1);
        c.energy += FOOD_ENERGY;
        c.eaten++;
        world.totalEaten++;
      }
    }
    if (c.energy > 240) c.energy = 240;
  }

  function steerToward(angle, target) {
    var d = target - angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return angle + d * 0.12;
  }

  function step(world) {
    world.tick++;
    var rng = world.rng;
    // plankton drift + regrow
    for (var i = 0; i < world.plankton.length; i++) {
      var p = world.plankton[i];
      p.drift += 0.004;
      p.x += Math.cos(p.drift) * 0.12;
      p.y += Math.sin(p.drift) * 0.12 - 0.03;
      if (p.x < 0) p.x += WORLD_W; if (p.x > WORLD_W) p.x -= WORLD_W;
      if (p.y < 0) p.y += WORLD_H; if (p.y > WORLD_H) p.y -= WORLD_H;
    }
    if (world.plankton.length < PLANKTON_TARGET) {
      for (var r = 0; r < PLANKTON_REGROW && world.plankton.length < MAX_PLANKTON; r++) {
        world.plankton.push(makePlankton(rng));
      }
    }
    // creatures
    var newborns = [];
    for (var j = 0; j < world.creatures.length; j++) {
      var c = world.creatures[j];
      stepCreature(world, c);
      if (c.energy <= 0 || c.age > MAX_AGE) {
        c.dead = true;
        world.deaths++;
        // the body returns to the water as food
        var n = 3 + Math.floor(rng() * 3);
        for (var m = 0; m < n && world.plankton.length < MAX_PLANKTON; m++) {
          world.plankton.push({
            x: clamp(c.x + (rng() * 40 - 20), 4, WORLD_W - 4),
            y: clamp(c.y + (rng() * 40 - 20), 4, WORLD_H - 4),
            drift: rng() * Math.PI * 2
          });
        }
      } else if (c.energy >= REPRO_ENERGY && world.creatures.length + newborns.length < MAX_POP) {
        c.energy -= REPRO_COST;
        c.children++;
        world.births++;
        newborns.push(spawnCreature(world, mutateGenome(c.genome, rng), c));
      }
    }
    if (newborns.length || world.creatures.some(function (x) { return x.dead; })) {
      world.creatures = world.creatures.filter(function (x) { return !x.dead; }).concat(newborns);
    }
    // extinction rescue: reseed a small founder group (keeps the pool alive)
    if (world.creatures.length === 0) {
      for (var f = 0; f < 24; f++) world.creatures.push(spawnCreature(world, randomGenome(rng), null));
    }
    return world;
  }

  // ---------- stats / spotlight ----------
  function stats(world) {
    var n = world.creatures.length;
    var sumE = 0, sumAge = 0, oldest = null, best = null;
    var lineages = {};
    for (var i = 0; i < n; i++) {
      var c = world.creatures[i];
      sumE += c.energy; sumAge += c.age;
      if (!oldest || c.age > oldest.age) oldest = c;
      if (!best || c.eaten + c.children * 8 > best.eaten + best.children * 8) best = c;
      lineages[c.lineage] = (lineages[c.lineage] || 0) + 1;
    }
    var topLineage = null, topCount = 0;
    for (var k in lineages) if (lineages[k] > topCount) { topCount = lineages[k]; topLineage = +k; }
    return {
      tick: world.tick,
      population: n,
      plankton: world.plankton.length,
      avgEnergy: n ? sumE / n : 0,
      avgAge: n ? sumAge / n : 0,
      maxGeneration: world.maxGeneration,
      births: world.births,
      deaths: world.deaths,
      totalEaten: world.totalEaten,
      oldest: oldest,
      best: best,
      topLineage: topLineage,
      topLineageCount: topCount,
      lineageCount: Object.keys(lineages).length
    };
  }

  // gardener actions
  function dropBloom(world, x, y, count) {
    var rng = world.rng;
    count = count || 26;
    for (var i = 0; i < count && world.plankton.length < MAX_PLANKTON; i++) {
      var a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 70;
      world.plankton.push({
        x: clamp(x + Math.cos(a) * r, 4, WORLD_W - 4),
        y: clamp(y + Math.sin(a) * r, 4, WORLD_H - 4),
        drift: rng() * Math.PI * 2
      });
    }
  }

  function rain(world, count) {
    var rng = world.rng;
    count = count || 60;
    for (var i = 0; i < count && world.plankton.length < MAX_PLANKTON; i++) {
      world.plankton.push(makePlankton(rng));
    }
  }

  var api = {
    makeRng: makeRng,
    randomGenome: randomGenome,
    mutateGenome: mutateGenome,
    brainForward: brainForward,
    createWorld: createWorld,
    step: step,
    stats: stats,
    dropBloom: dropBloom,
    rain: rain,
    WORLD_W: WORLD_W,
    WORLD_H: WORLD_H,
    INPUTS: INPUTS,
    HIDDEN: HIDDEN,
    OUTPUTS: OUTPUTS,
    N_WEIGHTS: N_WEIGHTS,
    MAX_POP: MAX_POP,
    MAX_PLANKTON: MAX_PLANKTON,
    GENE: GENE
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GenePoolCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
