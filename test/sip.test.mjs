import test from 'node:test';
import assert from 'node:assert/strict';
import { Spring } from '../src/sip.js';

// Independent RK4 integration of x'' = w²(target-x) - 2*z*w*x'.
function reference({ x, v, w, z, target, dt }) {
  const n = Math.ceil(dt * 20000), h = dt / n;
  const acceleration = (position, velocity) => w * w * (target - position) - 2 * z * w * velocity;
  for (let i = 0; i < n; i++) {
    const k1x = v, k1v = acceleration(x, v);
    const k2x = v + k1v * h / 2, k2v = acceleration(x + k1x * h / 2, v + k1v * h / 2);
    const k3x = v + k2v * h / 2, k3v = acceleration(x + k2x * h / 2, v + k2v * h / 2);
    const k4x = v + k3v * h, k4v = acceleration(x + k3x * h, v + k3v * h);
    x += h * (k1x + 2 * k2x + 2 * k3x + k4x) / 6;
    v += h * (k1v + 2 * k2v + 2 * k3v + k4v) / 6;
  }
  return { x, v };
}

test('Spring matches fine-step reference across damping regimes and two-second frame gaps', () => {
  for (const z of [0, .17, .95, 1 - 1e-8, 1, 1 + 1e-8, 1.6, 8]) {
    for (const dt of [1 / 240, 1 / 60, .2, 1, 2]) {
      const spring = new Spring(23, z, -.45);
      spring.kick(1.9);
      spring.step(dt, .8);
      const expected = reference({ x: -.45, v: 1.9, w: 23, z, target: .8, dt });
      assert(Math.abs(spring.x - expected.x) < 2e-8, `position: z=${z}, dt=${dt}`);
      assert(Math.abs(spring.v - expected.v) < 2e-7, `velocity: z=${z}, dt=${dt}`);
    }
  }
});

test('Large steps remain finite, dissipate energy, and agree with ordinary frame partitions', () => {
  for (const z of [.17, 1, 8, 100]) {
    const large = new Spring(23, z, -1), frames = new Spring(23, z, -1);
    large.kick(7); frames.kick(7);
    const initialEnergy = .5 * 7 ** 2 + .5 * 23 ** 2;
    large.step(2, 0);
    for (let i = 0; i < 120; i++) frames.step(1 / 60, 0);
    assert(Number.isFinite(large.x) && Number.isFinite(large.v));
    assert(.5 * large.v ** 2 + .5 * 23 ** 2 * large.x ** 2 <= initialEnergy + 1e-10);
    assert(Math.abs(large.x - frames.x) < 1e-10);
    assert(Math.abs(large.v - frames.v) < 1e-9);
  }
});

test('The authored underdamped springs retain their previous sixty-frame-per-second feel', () => {
  for (const [w, z] of [[23, .17], [15, .26], [21, .24], [22, .38]]) {
    const spring = new Spring(w, z, 0);
    spring.kick(7.5);
    let x = 0, v = 7.5, error = 0;
    for (let frame = 0; frame < 120; frame++) {
      spring.step(1 / 60, 0);
      for (let substep = 0; substep < 4; substep++) {
        v += (-w * w * x - 2 * z * w * v) / 240;
        x += v / 240;
      }
      error = Math.max(error, Math.abs(spring.x - x));
    }
    assert(error < .025, `authored motion drifted: w=${w}, z=${z}, error=${error}`);
  }
});

test('Zero or invalid frame durations preserve state; a zero-frequency spring drifts at its velocity', () => {
  const spring = new Spring(15, .26, .4);
  spring.kick(2);
  for (const dt of [0, -1, NaN, Infinity]) {
    assert.equal(spring.step(dt, .8), .4);
    assert.equal(spring.v, 2);
  }
  const drift = new Spring(0, 1, .4);
  drift.kick(2);
  assert.equal(drift.step(2, .8), 4.4);
  assert.equal(drift.v, 2);
});
