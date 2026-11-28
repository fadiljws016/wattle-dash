// Wattle Dash — tuning constants. Every gameplay number lives here so the
// feel of the run can be balanced from one place.
'use strict';

const CONFIG = {
  // Track geometry: three lanes down a straight farm valley.
  laneWidth: 2.3,
  laneXs: [-2.3, 0, 2.3],
  trackHalfWidth: 4.6,
  viewDistance: 190,        // scenery and obstacles live between z=-190 and z=+14
  recycleZ: 14,

  // The run.
  freedomDistance: 1400,    // metres to the Freedom Gate — reaching it wins the run
  startSpeed: 11.5,         // metres per second when the coop door bursts open
  maxSpeed: 27,
  speedRamp: 0.16,          // extra m/s gained per second survived
  gravity: 34,
  jumpVelocity: 12.4,
  slideSeconds: 0.62,
  laneSwitchSeconds: 0.16,

  // The farmer: he closes in whenever the turkey stumbles and falls back
  // while the run stays clean. danger is 0 (far behind) .. 1 (hands on you).
  dangerFromHit: 0.42,
  dangerRecovery: 0.055,    // per second of clean running
  farmerCatchDanger: 0.999,
  lives: 3,
  invulnerableSeconds: 1.15,

  // Scoring.
  scorePerMetre: 10,
  cornScore: 25,
  goldenCornScore: 150,
  nearMissScore: 15,

  // Obstacle pacing: a new pattern row every spawnGap metres, shrinking a
  // little as the run speeds up.
  spawnGapStart: 26,
  spawnGapMin: 17,

  // Palette — golden-hour farm valley.
  sky: 0xffb066,
  skyLow: 0xffd9a0,
  fog: 0xe07f3e,
  sunColor: 0xffe3b3,
  grass: 0x77a944,
  grassDark: 0x5d8a33,
  dirt: 0x9a6a3c,
  dirtEdge: 0x7c5228,
};
