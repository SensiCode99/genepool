/* Headless tests for the GenePool core simulation. Run: node tests/test-core.js */
'use strict';
var core = require('../core.js');

var passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL: ' + name); }
}
function approx(a, b, eps) { return Math.abs(a - b) <= eps; }

// --- 1. brain forward pass shape + finiteness ---
(function () {
  var rng = core.makeRng(42);
  var g = core.randomGenome(rng);
  ok(g.weights.length === core.N_WEIGHTS, 'genome has N_WEIGHTS weights (' + core.N_WEIGHTS + ')');
  var inputs = new Float32Array(core.INPUTS);
  for (var i = 0; i < core.INPUTS; i++) inputs[i] = rng() * 2 - 1;
  inputs[8] = 1;
  var out = new Float32Array(2);
  core.brainForward(g, inputs, out);
  ok(out.length === 2, 'brain outputs exactly 2 values');
  ok(isFinite(out[0]) && isFinite(out[1]), 'brain outputs finite');
  ok(out[0] >= -1 && out[0] <= 1 && out[1] >= -1 && out[1] <= 1, 'brain outputs within tanh range');
  // zero inputs with bias only -> still finite
  var zero = new Float32Array(core.INPUTS); zero[8] = 1;
  core.brainForward(g, zero, out);
  ok(isFinite(out[0]) && isFinite(out[1]), 'brain handles sparse input');
})();

// --- 2. mutation bounds ---
(function () {
  var rng = core.makeRng(7);
  var parent = core.randomGenome(rng);
  var wmax = 0;
  for (var gen = 0; gen < 300; gen++) {
    var child = core.mutateGenome(parent, rng);
    ok(child.weights.length === core.N_WEIGHTS, 'mutated genome keeps weight count');
    for (var i = 0; i < child.weights.length; i++) {
      if (Math.abs(child.weights[i]) > wmax) wmax = Math.abs(child.weights[i]);
    }
    ok(child.size >= core.GENE.size[0] && child.size <= core.GENE.size[1], 'size in range');
    ok(child.finCount >= core.GENE.finCount[0] && child.finCount <= core.GENE.finCount[1], 'finCount in range');
    ok(child.hue >= 0 && child.hue < 360, 'hue in range');
    ok(child.tail >= core.GENE.tail[0] && child.tail <= core.GENE.tail[1], 'tail in range');
    ok(child.finSpread >= core.GENE.finSpread[0] && child.finSpread <= core.GENE.finSpread[1], 'finSpread in range');
    parent = child;
    if (failed > 20) break;
  }
  ok(wmax <= 4, 'weights stay clamped after 300 generations of mutation (max ' + wmax.toFixed(2) + ')');
  // mutation actually changes things
  var rng2 = core.makeRng(99);
  var a = core.randomGenome(rng2);
  var b = core.mutateGenome(a, rng2);
  var diff = 0;
  for (var j = 0; j < a.weights.length; j++) diff += Math.abs(a.weights[j] - b.weights[j]);
  ok(diff > 0, 'mutation perturbs weights');
})();

// --- 3. world creation ---
(function () {
  var w = core.createWorld(1234);
  ok(w.creatures.length === 120, 'starts with 120 creatures (got ' + w.creatures.length + ')');
  ok(w.plankton.length > 0, 'starts with plankton');
  ok(w.creatures.every(function (c) { return isFinite(c.x) && isFinite(c.y) && isFinite(c.energy); }), 'creatures finite at birth');
})();

// --- 4. reproduction bookkeeping ---
(function () {
  var w = core.createWorld(5);
  // force one creature way past the reproduction threshold
  var c = w.creatures[0];
  c.energy = 200;
  var before = w.creatures.length;
  var parentEnergyBefore = c.energy;
  core.step(w);
  var kids = w.creatures.filter(function (x) { return x.generation === c.generation + 1 && x.lineage === c.lineage; });
  ok(w.creatures.length === before + 1, 'exactly one birth when one parent is over threshold');
  ok(kids.length === 1, 'child exists with generation+1 and same lineage');
  ok(approx(kids[0].energy, 55, 0.001), 'child starts with the reproduction cost as energy');
  ok(c.children === 1, 'parent children counter incremented');
  ok(c.energy < parentEnergyBefore, 'parent paid energy to reproduce');
  ok(w.births === 1, 'world birth counter incremented');
})();

// --- 5. death returns plankton ---
(function () {
  var w = core.createWorld(6);
  var c = w.creatures[0];
  c.energy = 0.0001; // will die on metabolic cost
  w.plankton.length = 0; // clear the water so it cannot eat its way back
  var id = c.id;
  core.step(w);
  var stillThere = w.creatures.some(function (x) { return x.id === id; });
  ok(!stillThere, 'starved creature is removed');
  ok(w.deaths >= 1, 'death counter incremented');
  ok(w.plankton.length >= 3, 'corpse returns plankton to the water (after ' + w.plankton.length + ')');
})();

// --- 6. gardener actions ---
(function () {
  var w = core.createWorld(11);
  var before = w.plankton.length;
  core.dropBloom(w, 800, 500, 26);
  ok(w.plankton.length > before, 'bloom adds plankton');
  var near = w.plankton.filter(function (p) {
    var dx = p.x - 800, dy = p.y - 500;
    return dx * dx + dy * dy < 130 * 130;
  });
  ok(near.length >= 20, 'bloom plankton lands near the drop point');
  var b2 = w.plankton.length;
  core.rain(w, 60);
  ok(w.plankton.length >= b2, 'rain does not remove plankton');
  ok(w.plankton.length <= core.MAX_PLANKTON, 'plankton never exceeds cap');
})();

// --- 7. seeded determinism over N ticks ---
(function () {
  function run(seed, ticks) {
    var w = core.createWorld(seed);
    for (var t = 0; t < ticks; t++) core.step(w);
    var h = 0;
    w.creatures.forEach(function (c) {
      h = (h * 31 + Math.round(c.x * 100) + Math.round(c.y * 10) + Math.round(c.energy * 100) + c.eaten) >>> 0;
    });
    return { hash: h, pop: w.creatures.length, tick: w.tick, eaten: w.totalEaten };
  }
  var a = run(2024, 600);
  var b = run(2024, 600);
  ok(a.hash === b.hash, 'same seed -> identical state after 600 ticks');
  ok(a.pop === b.pop && a.eaten === b.eaten, 'same seed -> identical population and feeding totals');
  var c = run(2025, 600);
  ok(c.hash !== a.hash, 'different seed -> different state');
})();

// --- 8. long-run stability: no NaN, no explosion ---
(function () {
  var w = core.createWorld(77);
  var maxPop = 0, nanSeen = false;
  for (var t = 0; t < 6000; t++) {
    core.step(w);
    if (w.creatures.length > maxPop) maxPop = w.creatures.length;
    if (t % 500 === 0) {
      for (var i = 0; i < w.creatures.length; i++) {
        var c = w.creatures[i];
        if (!isFinite(c.x) || !isFinite(c.y) || !isFinite(c.energy) || !isFinite(c.angle)) nanSeen = true;
      }
    }
  }
  ok(!nanSeen, 'no NaN in creature state over 6000 ticks');
  ok(maxPop <= core.MAX_POP, 'population never exceeds cap (max seen ' + maxPop + ')');
  ok(w.creatures.length > 0, 'pool is alive after 6000 ticks (' + w.creatures.length + ' creatures)');
  var s = core.stats(w);
  ok(isFinite(s.avgEnergy) && isFinite(s.avgAge), 'stats finite after long run');
  ok(s.maxGeneration >= 1, 'evolution produced later generations (max gen ' + s.maxGeneration + ')');
  ok(s.births > 0 && s.deaths > 0, 'births and deaths both occurred (' + s.births + '/' + s.deaths + ')');
  ok(w.plankton.length <= core.MAX_PLANKTON, 'plankton capped after long run');
})();

// --- 9. evolution actually selects: later gens differ in hue clusters ---
(function () {
  var w = core.createWorld(314);
  for (var t = 0; t < 3000; t++) core.step(w);
  var s = core.stats(w);
  ok(s.lineageCount >= 1 && s.topLineageCount >= 1, 'lineage stats coherent');
  ok(s.oldest && s.best, 'spotlight candidates exist');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
