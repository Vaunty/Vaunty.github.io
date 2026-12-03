import * as THREE from 'three';

export const DISCARD_DURATION = 1.08;
const RELEASE = .30, FLIGHT = .62;
const smooth = t => THREE.MathUtils.smootherstep(t, 0, 1);

// A discard owns the outgoing drink until it is offscreen. The original carton
// nodes stay in their authored hierarchy; only a temporary copy is thrown.
export function createDrinkDiscard({ scene, camera, state, onRestored = () => {} }) {
  let action = null;
  // The frog can start running before a released drink finishes its flight.
  const flying = [];
  const original = show => {
    for (const key of ['Box', 'Straw', 'Liquid']) if (state.nodes[key]) state.nodes[key].visible = show;
  };
  function poseFlight(prop, elapsed) {
    const travel = smooth(elapsed / FLIGHT);
    prop.drink.position.copy(prop.start).addScaledVector(prop.direction, travel);
    prop.drink.position.y += Math.sin(travel * Math.PI) * .65 - travel * travel * .85;
    prop.drink.quaternion.copy(prop.rotation);
    prop.drink.rotateZ(travel * 4.1);
    prop.drink.scale.copy(prop.scale).multiplyScalar(1 - .999 * smooth((travel - .45) / .55));
  }
  function stepProp(prop, dt) {
    prop.flightTime += Math.max(0, dt);
    poseFlight(prop, prop.flightTime);
    if (prop.flightTime >= FLIGHT) {
      prop.drink.visible = false;
      prop.drink.removeFromParent();
      return false;
    }
    return true;
  }
  function clearFlying() {
    while (flying.length) {
      const prop = flying.pop();
      prop.drink.removeFromParent();
    }
  }
  function finish(immediate = false, carryDt = 0) {
    if (immediate) clearFlying();
    if (!action) return;
    const restoreDefault = action.restoreDefault;
    const keepFlying = !immediate && !restoreDefault && action.released && action.time < action.release + FLIGHT && !!state.skeletal?.fastPacing;
    if (keepFlying) {
      const prop = {
        drink: action.drink,
        start: action.start,
        scale: action.scale,
        rotation: action.rotation,
        direction: action.direction,
        flightTime: action.time - action.release,
      };
      if (carryDt <= 0 || stepProp(prop, carryDt)) flying.push(prop);
    } else {
      action.drink.removeFromParent();
    }
    action = null;
    state.skeletal?.finishDiscard(restoreDefault);
    state.heldDrink = state.drinkProfile = null;
    original(restoreDefault);
    if (restoreDefault) onRestored();
  }
  return {
    begin(restoreDefault = false) {
      // A choice made during Back reuses the outgoing throw and stays empty.
      // Unless the run home has already started, it also skips that run: the
      // frog goes straight from where it threw to the cabinet.
      if (action) {
        action.restoreDefault = restoreDefault;
        if (!restoreDefault && state.skeletal?.cancelReturn?.()) {
          const earlyEnd = state.skeletal?.fastPacing ? state.skeletal.throwLaunchAt : action.throwEnd;
          action.throwEnd = Math.min(action.throwEnd, earlyEnd);
          action.duration = Math.min(action.duration, action.throwEnd);
        }
        return;
      }
      const N = state.nodes;
      let drink = state.heldDrink;
      if (!drink && N.Box.visible) {
        drink = new THREE.Group(); drink.name = 'DiscardedDefaultDrink';
        for (const key of ['Box', 'Straw', 'Liquid']) drink.add(N[key].clone(true));
        N.DrinkRig.add(drink);
      }
      original(false);
      if (!drink) { if (restoreDefault) { original(true); onRestored(); } return; }
      drink.updateWorldMatrix(true, true);
      const distance = camera.position.distanceTo(drink.getWorldPosition(new THREE.Vector3()));
      const width = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect;
      // Full body: Back's throw happens where the frog stands (beside the
      // tray after a selection); it then runs home before the carton returns.
      // For a new selection on the fast-paced frog, launch the run shortly after
      // release while the detached drink continues flying offscreen cleanly.
      const throwEnd = state.skeletal
        ? (!restoreDefault && state.skeletal.fastPacing ? state.skeletal.throwLaunchAt : 1.2)
        : DISCARD_DURATION;
      const run = restoreDefault ? state.skeletal?.planReturn?.() || 0 : 0;
      action = { drink, restoreDefault, time: 0, released: false, throwEnd,
        duration: throwEnd + run, release: state.skeletal ? .533333 : RELEASE,
        handPosition: N.DrinkRig.position.clone(), handRotation: N.DrinkRig.quaternion.clone(),
        direction: new THREE.Vector3(width * .72, .1, 0).applyQuaternion(camera.quaternion) };
    },
    update(dt, autoFinish = true) {
      if (!action) return;
      const a = action, rig = state.nodes.DrinkRig;
      a.time += Math.max(0, dt);
      if (state.skeletal) state.skeletal.discard(a.time);
      else {
        const windup = smooth(a.time / a.release);
        const gesture = windup * (1 - smooth((a.time - a.release) / .32));
        rig.position.y += gesture * .075;
        rig.rotateZ(-gesture * .20);
        rig.position.lerp(a.handPosition, 1 - windup);
        rig.quaternion.slerp(a.handRotation, 1 - windup);
      }
      if (!a.released && a.time >= a.release) {
        scene.attach(a.drink);
        a.start = a.drink.position.clone(); a.scale = a.drink.scale.clone(); a.rotation = a.drink.quaternion.clone();
        a.released = true;
        state.heldDrink = state.drinkProfile = null;
      }
      if (a.released) {
        poseFlight(a, a.time - a.release);
        if (a.time >= a.release + FLIGHT) a.drink.visible = false;
      }
      if (autoFinish && a.time >= a.duration) finish();
    },
    updateFlying(dt) {
      for (let i = flying.length - 1; i >= 0; i--) {
        if (!stepProp(flying[i], dt)) flying.splice(i, 1);
      }
    },
    finish,
    get active() { return !!action; },
    get remaining() { return action ? Math.max(0, action.duration - action.time) : 0; },
    // The part of the remaining time that is still the throw itself.
    get throwRemaining() { return action ? Math.max(0, Math.min(action.duration, action.throwEnd) - action.time) : 0; },
  };
}
