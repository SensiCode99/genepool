/* Bundles core.js + game.js into the single self-contained index.html. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(dir + '/index.src.html', 'utf8');
const core = readFileSync(dir + '/core.js', 'utf8');
const game = readFileSync(dir + '/game.js', 'utf8');

const out = src
  .replace('/*__CORE__*/', () => core)
  .replace('/*__GAME__*/', () => game);

if (out.includes('__CORE__') || out.includes('__GAME__')) {
  throw new Error('placeholder left unfilled');
}
writeFileSync(dir + '/index.html', out);
console.log('index.html written,', out.length, 'bytes');
