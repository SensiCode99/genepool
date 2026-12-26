# GenePool — design notes

Working title: **GenePool**. V1 is the living core: neural brains, genetic
bodies, energy economics, gardener tools. Deliberately calm — a screensaver
you can garden, not an arcade game.

## V1 tuning notes

- Founders: 120 random genomes. Population cap 280, plankton target ~520.
- Reproduction threshold 120 energy; child starts with the 55 the parent pays.
- Early minutes run hot (births outpace deaths while plankton is plentiful);
  scarcity is what starts selecting. Long-horizon balance — whether lineages
  stabilise, cycle, or collapse into one dominant school — is an open
  playtest question, not a solved one.
- Sensing is O(population × plankton) per tick; fine at V1 caps, but a
  spatial grid is the first optimisation if caps rise.

## V2 candidates

- **Predators.** A second species (or a predatory body gene) that eats
  creatures instead of plankton — arms-race evolution, red-queen dynamics.
- **Terrain.** Rocks, weed beds and currents: shelter, ambush cover, and
  plankton that regrows faster in the light shallows. Space creates niches.
- **Day / night.** A slow light cycle that moves plankton growth and
  creature activity; nocturnal lineages become possible.
- **Champion genomes.** Export the elder/best creature's genome as a small
  shareable code; import codes to seed a pool with someone else's champion.
- **Lineage tree.** A family-tree view: which lineages split, which died
  out, and when — the pool's own natural history museum.
- **Seasons / events.** Occasional algae blooms, cold snaps, or a dropped
  rock that reshapes the pool, as gentle selection shocks.
- **Sound ecology.** Creature calls pitched by genome, so a dominant
  lineage slowly changes what the pool sounds like.

## Principles

- Nothing scripted: behaviour must emerge from brains + bodies + energy,
  never from hand-authored creature logic.
- The player gardens; they never steer a creature directly.
- Calm surface, real stakes underneath: creatures genuinely live or die by
  their genomes.
