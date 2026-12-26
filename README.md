# GenePool

A living world that evolves itself.

GenePool is a tide pool full of small swimming creatures, and nothing in it
is scripted. Every creature is driven by a tiny neural-network brain and
built from a genome — size, fin count, tail length and colour are all genes.
Creatures that eat well reproduce; their children inherit the brain and the
body with small mutations. Creatures that don't, starve, and their bodies
return to the water as food. Leave it running and species that never existed
before emerge, cluster by lineage colour, compete, and vanish.

There is no player character and no score. You are the gardener.

## How evolution works

- **Brain.** Each creature runs a feedforward network (9 inputs → 8 hidden →
  2 outputs). Inputs: direction and distance to the nearest plankton, to the
  nearest neighbour, its own energy, distance to the pool wall, and a bias.
  Outputs: turn and thrust.
- **Body.** The genome also carries body genes — size, fin count, fin
  spread, tail length, hue. Bigger bodies eat from further away but burn
  more energy just staying alive, so size is a real trade-off, not a buff.
- **Energy is the currency.** Eating plankton adds energy. Moving drains it,
  faster for bigger and harder-swimming bodies. Above a threshold a creature
  splits off a child, paying half its surplus. At zero, it dies.
- **Mutation.** Children inherit weights and body genes with gaussian
  perturbations. Hue drifts only slightly per generation, so over time
  related creatures share a colour and lineages become visible as schools.
- **The loop closes.** Dead creatures dissolve into plankton, plankton
  regrows slowly, and the pool's carrying capacity does the selecting.

## Controls

| Action | Effect |
| --- | --- |
| Tap / click the water | Drop a food bloom where you tapped |
| Tap / click a creature | Inspect it: age, energy, generation, body genes, and a live picture of its brain firing |
| Rain food | Scatter plankton across the whole pool |
| Spotlight elder | Camera follows the oldest living creature and its lineage |
| ❚❚ / 1× / 2× / 4× | Pause and simulation speed |
| Sound | Soft ambient pad and water tones (off by default) |
| New pool | Reseed a fresh world with a new random founder population |

Fully playable with mouse or touch.

## Files

- `index.html` — the game, one self-contained file (built, do not edit by hand)
- `core.js` — the simulation: genomes, brains, evolution, world step (DOM-free)
- `game.js` — canvas renderer, gardener tools, inspect panel, ambient audio
- `index.src.html` — page template with the UI and styles
- `build-bundle.mjs` — inlines `core.js` + `game.js` into `index.html`
- `tests/test-core.js` — headless tests: `node tests/test-core.js`

## Design notes

See `DESIGN.md` for where this goes next.

## License

MIT — see [LICENSE](LICENSE).
