import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0);
const smooth = t => THREE.MathUtils.smootherstep(t, 0, 1);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const pose = o => ({ p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
const restore = (o, r) => { o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); };

// Selection pacing in seconds. Matthew asked for a materially shorter wait, so
// the authored 1.6 s Press and Pickup clips are retimed uniformly (events,
// reach, contact and retraction keep their proportions) instead of skipped.
export const PACE = Object.freeze({
  press: .90, pickup: 1.05,
  // The throw plays at this rate before the walk (authored 1.2 s).
  discardRate: 1.6,
  // Footsteps: shortest step, longest step and peak travel speed, plus the
  // average speed of a swinging foot, all in unscaled frog units. Steps slow
  // down for long strides so no swinging leg exceeds the joint-rate limits.
  stepTime: .24, stride: .52, sideStride: .34, speed: 2.2, swingSpeed: 6.2, swingTurn: THREE.MathUtils.degToRad(600),
});
// Running, for the trip to the cabinet (and home again on Back). A walk sped
// up reads as a shuffle; a run differs in kind. The gait is planned from the
// root's own travel, by distance: footprints are evenly spaced (at most
// `stride`) along the path to the destination stance; each foot touches down
// when the body is `ahead` of its contact span before its print and leaves
// the floor once the body has passed the print by the rest of that span. The
// span is the whole spacing at a standstill (double support, never a slow
// float) and `flight` less of it at full speed, so both feet are in the air
// between strides of a real run, and no planted leg is ever left stretched
// behind a body that is still travelling. The swinging heel recovers high
// behind the knee (`clearance` at `peakAt`, the sole turned up by `kick`)
// before the knee drives the foot forward to a nearly flat landing, the body
// bounces (lowest at mid-stance, highest in flight), leans into the run (more
// while accelerating) and the bent arms pump opposite the legs (RUN_ARM). The body
// turns into the line of travel from the first instant and to its final
// facing while braking (timed: RUN.turnRate on average); the trailing foot
// then closes the stance. Unscaled frog units, seconds and radians. Short
// repositions walk.
const RUN = Object.freeze({
  stride: 1.5, firstStep: .6, speed: 4.4, ramp: .26, flight: .45, ahead: .40, minSwing: .17, maxFlight: .12, swingSpeed: 18, swingTurn: THREE.MathUtils.degToRad(900), closeTurn: THREE.MathUtils.degToRad(560),
  roll: .03, preRoll: .10, footTurn: THREE.MathUtils.degToRad(60), clearance: .22, peakAt: .36, travelDelay: .07, settleDelay: .12,
  heelStrike: THREE.MathUtils.degToRad(-4), toeOff: THREE.MathUtils.degToRad(24), kick: THREE.MathUtils.degToRad(6),
  lean: THREE.MathUtils.degToRad(10), accelLean: THREE.MathUtils.degToRad(4), crouch: .035, bounce: .06, sway: .35,
  minDistance: 1.1, turnRamp: .30, openStep: .40, insideTurn: THREE.MathUtils.degToRad(25),
  hipTwist: THREE.MathUtils.degToRad(6), shoulderTwist: THREE.MathUtils.degToRad(8),
});
// Snappier cartoon pacing for the polished tailored-jacket frog (cuts click-to-open
// wait materially while keeping every bone strictly under the 6.2 deg / 120 Hz
// continuity ceiling across all 8 routes on desktop and phone; protected legacy models
// keep PACE / RUN exact).
const FAST_PACE = Object.freeze({
  press: .77, pickup: .72,
  discardRate: 1.6,
  // Authored throw time at which the frog launches into its run while the
  // detached drink finishes flying offscreen on its own prop timer.
  throwLaunch: .64,
  settle: .015,
  securedClip: .78,
  stepTime: .24, stride: .58, sideStride: .37, speed: 3.1, swingSpeed: 6.1, swingTurn: THREE.MathUtils.degToRad(560), walkPad: .04,
});
const FAST_RUN = Object.freeze({
  ...RUN,
  stride: 1.50, firstStep: .46, speed: 4.65, ramp: .24, turnRamp: .26, minSwing: .20,
  flight: .42, crouch: .058, bounce: .045, clearance: .135, preRoll: .09,
  swingSpeed: 13.6, swingTurn: THREE.MathUtils.degToRad(840), closeTurn: THREE.MathUtils.degToRad(540),
  lean: THREE.MathUtils.degToRad(10.5),
});
// Full-body stage in world units (one floor), shared by the page layout and
// the route tests. Matthew asked for the bubble on the left, clear of both
// models, and the cabinet farther right with a clear gap from the frog: the
// frog stands under the bubble's tail and the cabinet keeps its own region,
// set slightly back so every footprint of a route stays on stage. Phones
// place the two side by side (no overlap) below a full-width bubble whose
// tail points at the frog. height/middle/width size the view; the page then
// fits its camera to the actual projected frog and cabinet.
export const FULL_BODY_LAYOUT = Object.freeze({
  desktop: { frog: { x: -1.35, z: 1.65, scale: .95 }, cabinet: { x: 2.85, z: -.30, scale: 1.05 }, height: 6.45, middle: 2.95, width: 6.15 },
  phone: { frog: { x: -1.45, z: 1.75, scale: .85 }, cabinet: { x: 1.85, z: -.15, scale: .95 }, height: 5.65, middle: 2.72, width: 6.30 },
});
// Where the frog stands to press: square to the panel, one arm's reach out,
// and offset to the left of the key so the right hand reaches out beside the
// head. The camera sees the hand on the key instead of the frog's back.
const STANCE = { standoff: 1.23, lateral: 1.22 };
// Empty-handed arms in the rest frame (glTF axes, frog facing +Z). The jacket
// is bell shaped (Blender MCP inspection: 0.93 wide at the shoulders, 1.17 at
// the hips) and the shoulder joints sit inside it at x = +/-0.74, so relaxed
// arms hang slightly outward with soft elbows pointing out and back.
// The arm-review derivative's forearms are a quarter thicker and its sleeves
// relax toward their chords as the elbows open (arm_sleeve_shapes.py), so the
// wrists hang 0.10 wider than the carton sculpt's arms did (1.31 / -1.33)
// and 0.05 higher, keeping each shoulder-wrist distance (the same soft ~41/46
// degree elbows): the thicker forearms then clear the bell instead of grazing
// it (77-80 posed forearm vertices inside the jacket per side at the old hang).
const RELAXED = {
  L: { wrist: new THREE.Vector3(1.41, -1.20, .16), pole: new THREE.Vector3(.62, -.10, -.78) },
  R: { wrist: new THREE.Vector3(-1.43, -1.25, .16), pole: new THREE.Vector3(-.62, -.10, -.78) },
};
// Natural side-of-torso empty-arm carriage for the tailored-jacket candidate
// (measured dynamically from nodes.Base: sideBell < 1.02). Matthew's 2026-11-20
// direction rejected the 38-degree outward flare and forward horizontal forearms.
// Upper arms hang close beside the torso (~24 deg abduction), forearms drop
// vertically beside the thighs (foreAbduct 4-8 deg) with a soft unlocked elbow
// bend in the arm's swing plane so wrists swing cleanly behind AND ahead of the
// hip with downward forearms throughout relaxed, walk, run and Back.
const RELAXED_TAILORED = { abduct: 24.5, swing: -3, bend: 22, foreAbduct: 7, walkSwing: 11, walkBend: 5 };
const RUN_ARM_TAILORED = { abduct: 24.5, lean: -3, front: 14, back: 23, bend: [16, 34], foreAbduct: [8, 4] };
// Wide-bell fallback for the untouched protected mascot-rigged.glb (sideBell ~1.16).
const RUN_ARM = { abduct: 38, lean: 6, front: 30, back: 24, forearm: [-8, 20], out: .15 };
const ARM_CHAIN = { L: ['UpperArmL', 'ForearmL', 'HandL'], R: ['UpperArmR', 'ForearmR', 'HandR'] };
// Empty hands straighten this share of the carton grip's 36-39 degree wrist
// bend (the hands angle in round the box). Keeping 35 % of it (the old .65)
// left the curled hands flared outward like claws on hanging arms (Matthew's
// 2026-11-18 front screenshot); the whole bend out lets each hand continue
// its forearm.
const RELAXED_WRIST = 1;
// The pressing elbow as a swivel about the shoulder-wrist axis (0 = out to
// the side, -90 = straight down): `low` for keys up to `from` frog units above
// the shoulder, easing to `high` by `to`. The carton hold's own pole (out and
// 34 degrees down on the bottom row) aimed the forearm straight at the key,
// i.e. straight away from the page camera behind the frog, so the puffy
// sleeve read as a hook with a hand on its end and no forearm (Matthew's
// 2026-11-18 rear screenshot). A low elbow lets the green forearm rise
// visibly to the key; the top rows already reach up and keep -50.
const PRESS_ELBOW = { low: THREE.MathUtils.degToRad(-70), high: THREE.MathUtils.degToRad(-50), from: .1, to: .9 };
// Empty-handed walking swings each wrist this far forward/back (frog units);
// turning is limited per footstep so a swinging foot never yaws abruptly.
const KNEE_FOLLOW = .5, FOREARM_TWIST = .5;
const ARM_SWING = .10, TURN_PER_STEP = THREE.MathUtils.degToRad(36), RAISE_DURATION = .55;
// Share of the press reach already made while arriving, and over how long.
const PRESS_LEAD = .30, LEAD_TIME = .30;
// The head is a dome whose underside starts at shoulder height and widens to
// 1.05 beyond the 0.74 shoulder joint (Blender MCP profile of the bind pose),
// so a straight arm raised above the shoulder runs into it. For keys more than
// `from` (frog units) above the shoulder the body leans away from the reaching
// arm, up to `angle` at `from + span`, as the hand rises: a straight reach to
// the top row pushed the right sleeve into the head (up to 164 new sleeve/head
// triangle pairs, 7.9 cm deep; 0 with this lean, BVH in three.js and Blender).
const PRESS_BEND = { from: .55, span: .40, angle: THREE.MathUtils.degToRad(18) };
// Throw times are authored Discard seconds. The page advances them at PACE.discardRate.
// The clip drives the torso and legs. Wrist paths use unscaled frog coordinates
// (+x left, +y up, +z forward) and arc-length progress so key spacing cannot vary speed.
// The left hand peaks at release and follows through. The right lets go early to clear the jacket.
// swivel: the elbow about the shoulder-wrist axis (degrees; 0 = out, -90 =
// down; null = the carton hold's own), flex: the wrist toward the palm
// (degrees; negative = cocked back), open: the window (s) in which the grip
// relaxes and the wrist straightens into the empty relaxed hand. The arms meet
// the relaxed pose exactly by `settle`.
const THROW = {
  L: {
    phases: [
      { t: [0, .16], points: [[.438, -.288, .893], [.511, -.213, .828], [.621, -.100, .730]], speed: [[0, 0], [.08, 1], [.16, 0]] },
      // Toss -> release (peak speed) -> follow-through (the elbow keeps opening, slower) -> the arm falls to the side.
      // After the follow-through the hand swings down about the shoulder at a constant elbow (~45 degrees): the elbow opens once.
      { t: [.16, 1.16], points: [[.621, -.100, .730], [.92, .05, 1.10], [1.073, .086, 1.361], [1.269, .026, 1.401], [1.378, -.05, 1.37],
        [1.405, -.649, 1.184], [1.39, -1.08, .732], [1.41, -1.20, .16]],
      speed: [[.16, 0], [.272, .85], [.328, .95], [.533, 1], [.653, .55], [.76, .50], [.90, .62], [1.04, .35], [1.16, 0]] },
    ],
    swivel: [[0, null], [.16, -30], [.50, -52], [.62, -58], [.72, -60], [.95, -57], [1.16, -55.5]],
    flex: [[0, 0], [.16, -6], [.45, -3], [.58, 5], [.68, 9], [.80, 7], [.95, 3], [1.16, 0]],
    open: [.46, .92],
    // Back pressed mid-sip: this hand joins its path from the sip pose by then (before the release).
    sipBlend: .45,
  },
  R: {
    // Leaves the carton early, arcs outside the jacket's flared lower edge,
    // then settles beside the hip without cutting through it at release.
    phases: [{ t: [0, 1.02], points: [[-.395, -.200, .951], [-.78, -.50, 1.05], [-1.16, -.86, .76], [-1.39, -1.07, .38], [-1.43, -1.25, .16]],
      speed: [[0, 0], [.12, 1], [.40, .80], [.70, .35], [1.02, 0]] }],
    swivel: [[0, null], [.30, -40], [.60, -53], [1.02, -55.5]],
    flex: [[0, 0], [.40, 4], [.70, 2], [1.02, 0]],
    open: [.08, .44],
    sipBlend: .70,
  },
  settle: [1.0, 1.16],
  // Back's throw leaves the held drink's own (closer) grip over this long.
  gripBlend: .18,
  // Back pressed mid-sip: the wrist paths join the throw's from the sip pose
  // (each side's sipBlend) and the drink's tilt unwinds over gripBlend +
  // tiltBlend per unit of lift.
  tiltBlend: .25,
  // A throw that starts while the arms are still rising into the returned
  // carton (Back's raise, RAISE_DURATION) starts from that partly relaxed
  // pose and joins the throw over this long (it used to snap to the hold:
  // up to 120 degrees in one frame).
  raiseBlend: .55,
};
// Each phase: a centripetal Catmull-Rom path walked at its keyed relative speed (integrated once into an
// arc-length progress table, normalised to arrive exactly at the phase end).
function compileThrow(spec) {
  const copy = {
    settle: spec.settle, gripBlend: spec.gripBlend, tiltBlend: spec.tiltBlend, raiseBlend: spec.raiseBlend,
    L: { ...spec.L, phases: spec.L.phases.map(p => ({ ...p, points: p.points.map(v => v.slice()) })) },
    R: { ...spec.R, phases: spec.R.phases.map(p => ({ ...p, points: p.points.map(v => v.slice()) })) },
  };
  for (const side of ['L', 'R']) for (const phase of copy[side].phases) {
    phase.curve = new THREE.CatmullRomCurve3(phase.points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
    const n = 240, [t0, t1] = phase.t, table = [0];
    for (let i = 1; i <= n; i++) {
      const a = t0 + (t1 - t0) * (i - 1) / n, b = t0 + (t1 - t0) * i / n;
      table.push(table[i - 1] + (Math.max(0, keyed(phase.speed, a)) + Math.max(0, keyed(phase.speed, b))) / 2);
    }
    phase.progress = t => { const x = THREE.MathUtils.clamp((t - t0) / (t1 - t0), 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return (table[i] + (table[i + 1] - table[i]) * (x - i)) / table[n]; };
  }
  return copy;
}
const THROW_COMPILED = compileThrow(THROW);
// Palm normals of the carton-squeezing hands at bind (glTF Mascot frame;
// Blender MCP, scripts/frog/arm-review/arm_motion_shapes.py): the wrist flexes
// toward them.
const PALM = { L: new THREE.Vector3(-.9031, .1256, -.4106), R: new THREE.Vector3(.8442, -.0585, -.5328) };
// On the arm-review rig, ArmLine straightens a free forearm and HandRelax opens its grip.
// Elbow and sleeve correctives follow bend angle even when the hand holds a drink.
const ARM_SHAPES = ['HandRelax.L', 'HandRelax.R', 'ArmLine.L', 'ArmLine.R', 'ArmRelax.L', 'ArmRelax.R', 'ArmBend.L', 'ArmBend.R'];
const SLEEVE_SHAPES = ['SleeveRelax.L', 'SleeveRelax.R', 'SleeveBend.L', 'SleeveBend.R'];
// Sleeves follow the upper arm rigidly. As each crown or dome rises in the
// chest's rest frame, its corrective tucks it under the head. The reference
// points and rise limits come from the GLB's extras.sleeveShapes.shoulder.
const SHOULDER_SHAPES = { crown: 'SleeveCrown', dome: 'SleeveDome' };
// Pickup torso: share of the authored chest and pelvis pitch kept (more bow
// drives the big head and visor into the door above the tray: BVH overlap of
// the posed skin up to 0.40 deep at 0.85 of it from a closer stance).
const PICKUP_LEAN = .50, PICKUP_PELVIS = .50;
// The deepest extra squat the reach may add beyond the authored crouch, as a
// share of the frog's scale, how far the hips sit back per unit of it, and
// how far the shoulders come forward (clavicle turn) for the reach. A
// straight-down squat of up to 0.7 folded the short legs to 6-24 degree knees
// and 6 degree ankles with the shins hidden under the shorts; the shoulders'
// reach lets the squat stay near the authored one (~50 degree knees) with the
// head, visor, jacket and hands clear of the cabinet.
const PICKUP_DROP = .40, PICKUP_SIT = .30, PICKUP_PROTRACT = THREE.MathUtils.degToRad(25);
// The tray is low and the page camera looks at it almost straight on, so a
// stance square in front of it put the frog's back over the whole catch
// (0% of the drink visible). The standoff turns `orbit` from the cabinet
// normal toward the frog's home side (the cabinet's left) and the frog faces
// the tray on that diagonal: a three-quarter view of reach, catch and lift.
// The frog's shoulders are as wide as the dispense opening, so the farther
// the orbit, the farther the left shoulder stands outside the opening: at 30
// degrees a natural elbow (out to the side) dragged the left forearm across
// the opening's corner (tray end wall and door trim, up to 2.6 cm deep) and the
// old fix bent that elbow back through the jacket instead. At 24 degrees the
// natural elbow clears the corner for every drink (2026-11-18 skin audit).
// standoff: [nearest, farthest]. The frog stands as far out as both wrists
// still reach the catch with `slack` of elbow bend, which keeps the jacket off
// the shelf lip and the head off the door; a near-straight arm would swing
// its elbow too fast at the catch. The hands grip square to the body.
const TRAY_STANCE = { standoff: [1.30, 1.80], orbit: THREE.MathUtils.degToRad(24), slack: .035 };
// The hands' path to the drink, in authored Pickup clip seconds (the catch is
// CATCH). The reach starts during the last `leadTime` s of the walk to the
// tray (`lead` of the way) and ends at a pre-grasp `out` in front of and `up`
// above the grip by `arrive`; the hands then push straight in along the
// cabinet normal over `push`, closing over `close`. A blend in joint space
// alone swept fingers through the tray lip and walls. The squat follows its
// own eased envelope (`squat`); after the catch the drink lifts over `lift`
// on a path that arcs `hump` above the straight line to clear the lip, while
// the body stands up from `rise` to the clip's end.
const TRAY_APPROACH = { out: .55, up: .20, arrive: .50, push: [.30, .733333], close: [.45, .70], squat: .62, lift: .60, rise: 1.0, lead: .45, leadTime: .30, hump: .10 };
const CATCH = .733333;
// The served drink sits this far (cabinet units) back from the tray point,
// still on the floor of the open recess, so fingers wrapping a low grip clear
// the shelf's front lip.
const TRAY_SEAT = .04;
// The elbows while the hands work at the tray: each swivels about its own
// shoulder-wrist axis from the relaxed arm's angle to `reach` (radians from
// "out", the frog's lateral side, slightly up) by `at` of the approach, and
// from the catch eases back to the carry hold's own angle (out and a little
// down) over `release` (clip seconds). Up a little while the hands push in
// keeps the cabinet-side forearm over the tray's end wall; down a little as
// the drink leaves keeps it off the door trim (1.7 / 1.3 cm at the tightest,
// skin audit at 240 Hz). The cabinet-normal pole used before pulled the
// elbows back and inward through the jacket (up to 1,855 skinned arm
// vertices, 42 cm deep); swivelling an angle instead of blending pole vectors
// keeps the elbow on its circle at an even rate with no flip. The arm-review
// derivative's forearms are a quarter thicker: 6 degrees up let the left one
// graze the door trim as the lift began (14 crossing triangle pairs, activity,
// desktop); 3 clears both the trim and the tray's end wall.
const TRAY_ELBOW = { reach: THREE.MathUtils.degToRad(3), at: .8, release: [.75, 1.15] };
// The empty hands' path around the bell-shaped jacket: the wrist keeps
// `wrist` (world units) outside the jacket's posed surface (or, for `skirt`
// below the hem, its footprint) on a smooth maximum of width `soft`; it first
// rises `rise` and makes `1 - lead` of its turn round the body early, then
// lowers to the tray last. skirt, soft and rise are unscaled frog units.
const BELL_ROUTE = { wrist: .16, skirt: .55, soft: .03, rise: .6, lead: .4 };
// The drink counts as secured (the section may open) once both hands hold
// it and the lift has carried it halfway out (clear of the tray lip), in
// Pickup clip seconds: the rest of the lift, the stand and the turn toward
// the viewer blend into the section instead of delaying it.
const SECURED = .80 + .5 * TRAY_APPROACH.lift;
// The authored Discard clip's length: Back's run home starts after it.
const THROW_END = 1.2;

// Sample a scalar throw track with cubic Hermite interpolation
// and zero endpoint velocity.
function keyed(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (keys[i + 1][0] < t) i++;
  const tangent = k => k === 0 || k === n - 1 ? 0 :
    (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]);
  const h = keys[i + 1][0] - keys[i][0], s = (t - keys[i][0]) / h;
  const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = 3 * s ** 2 - 2 * s ** 3, h11 = s ** 3 - s ** 2;
  return h00 * keys[i][1] + h10 * h * tangent(i) + h01 * keys[i + 1][1] + h11 * h * tangent(i + 1);
}

// One owner for the authored skeleton. No shader arm deformation, animation
// mixer or legacy DrinkRig writer is installed when this driver is active.
export function createSkeletalFrog(nodes, animations) {
  const metadata = nodes.Skeleton?.userData;
  if (metadata?.rig_version !== 'frog-rig-1.1' || !nodes.Hand?.isSkinnedMesh) return null;
  const contract = JSON.parse(metadata.rig_json);
  const mascot = nodes.Mascot, bones = Object.values(nodes).filter(o => o.isBone);
  // Sampling, placement and each IK solve refresh the affected world matrices.
  // Joint reads can use that snapshot instead of walking every ancestor again.
  const worldPosition = new THREE.Vector3(), worldScale = new THREE.Vector3();
  const wp = o => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
  const wq = o => {
    const quaternion = new THREE.Quaternion();
    o.matrixWorld.decompose(worldPosition, quaternion, worldScale);
    return quaternion;
  };
  const sampledPosition = new THREE.Vector3(), sampledQuaternion = new THREE.Quaternion();
  const rest = new Map(bones.map(o => [o, pose(o)]));
  const clips = new Map(animations.map(clip => [clip.name, { duration: clip.duration,
    tracks: clip.tracks.map(track => {
      const split = track.name.lastIndexOf('.'), node = nodes[track.name.slice(0, split)];
      return node?.isBone ? { node, property: track.name.slice(split + 1), sample: track.createInterpolant() } : null;
    }).filter(Boolean) }]));
  for (const name of ['Idle', 'WalkCycle', 'TurnLeft90', 'TurnRight90', 'Press', 'Pickup', 'Discard', 'Sip']) {
    if (!clips.has(name)) throw new Error(`Rig is missing ${name}`);
  }
  const socketRest = pose(nodes.HeldDrinkSocket);
  mascot.updateWorldMatrix(true, true);
  const drinkRest = nodes.DrinkRig.matrixWorld.clone();
  const drinkRestQ = new THREE.Quaternion(); drinkRest.decompose(new THREE.Vector3(), drinkRestQ, new THREE.Vector3());
  const drinkFromHead = nodes.HeadSquash.matrixWorld.clone().invert().multiply(drinkRest);
  const handFromDrink = ['L', 'R'].map(side => drinkRest.clone().invert().multiply(nodes[`Hand${side}`].matrixWorld));
  const originalHands = handFromDrink.map(m => m.clone());
  const authoredSocket = originalHands[0].clone().invert();
  const mouthLocal = {};
  for (const name of ['MouthContact', 'StrawMouth']) mouthLocal[name] = nodes.HeadSquash.worldToLocal(wp(nodes[name]));
  const home = new THREE.Vector3(), placement = { yaw: 0, scale: 1, floor: 0 };
  // Height (unscaled Mascot units) of footwear under the soles, e.g. geta.
  let soleLift = 0;
  // Where the frog stands between actions. A selection leaves it beside the
  // tray, facing the viewer (no walk back home); Back's discard runs it home.
  const station = { position: new THREE.Vector3(), yaw: 0, away: false };
  let action = null, phase = 'idle', elapsed = 0, currentDrink = null, raise = null, trayPoles = null;
  let returning = null, discardTime = 0, runEnvelope = 0;
  // Share of relaxed arms (Back's raise) when the current throw started.
  let throwFrom = 0;
  // The held drink's last idle sip (lift 0..1 and its profile) and the one a throw started from: Back pressed
  // mid-sip throws from the sip pose (it used to start from the resting grip, a 25 degree hand jump with the
  // drink leaping from the mouth to the chest in one frame).
  let lastSip = null, throwSip = null;
  const arms = {}, legs = {};
  for (const side of ['L', 'R']) {
    arms[side] = chain(`UpperArm${side}`, `Forearm${side}`, `Hand${side}`,
      new THREE.Vector3(side === 'L' ? 1 : -1, -.55, .25));
    // The forearm takes half of a hand's twist (see solve).
    arms[side].twistShare = FOREARM_TWIST; arms[side].endRest = nodes[`Hand${side}`].quaternion.clone();
    legs[side] = chain(`Thigh${side}`, `Shin${side}`, `Foot${side}`, new THREE.Vector3(0, 0, 1));
  }
  // Foot roll geometry from the rest pose: floor pivots behind and ahead of the
  // ankle, the lateral axis in foot-bone coordinates and the toes' rest local
  // rotation. A planted foot rolls about these pivots instead of sliding.
  const footGeometry = {};
  for (const side of ['L', 'R']) {
    const foot = nodes[`Foot${side}`], footQ = wq(foot), inverse = footQ.clone().invert(), ankle = wp(foot);
    const g = {
      toesPivot: wp(nodes[`Toes${side}`]).sub(ankle).applyQuaternion(inverse),
      heelPivot: wp(nodes[`Heel${side}`]).sub(ankle).applyQuaternion(inverse),
      lateral: new THREE.Vector3(1, 0, 0).applyQuaternion(inverse).normalize(),
      toesRest: nodes[`Toes${side}`].quaternion.clone(), sign: 1,
    };
    const pitched = footQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(g.lateral, .1));
    if (g.heelPivot.clone().applyQuaternion(pitched).y <= g.heelPivot.clone().applyQuaternion(footQ).y) g.sign = -1;
    footGeometry[side] = g;
    // The rest pose's own angle between knee and foot heading: the knee
    // follows only departures from it.
    const c = legs[side], pole = c.pole.clone().applyQuaternion(wq(c.frame).multiply(c.frameRestInverse)).setY(0);
    const ahead = g.toesPivot.clone().sub(g.heelPivot).applyQuaternion(footQ).setY(0);
    g.kneeTwist = pole.lengthSq() > 1e-8 && ahead.lengthSq() > 1e-8 ? Math.atan2(pole.x * ahead.z - pole.z * ahead.x, pole.x * ahead.x + pole.z * ahead.z) : 0;
  }
  // The bell-shaped jacket, measured once from its own skin at the bind pose
  // (one closed outward shell, 0.93 wide at the shoulders and 1.17 at the hem;
  // the lower bell is skinned to the Pelvis, the waist to the Spine, the top to
  // the Chest). Its surface radius about the body's vertical axis is kept per
  // height band and azimuth sector with each band's mean bone weights, so a
  // posed point maps back through the jacket's own blended deformation and is
  // compared with the rest surface. The empty hands are routed around it: a
  // chord from the relaxed hands to the tray put the forearms 30-40 cm inside.
  const bell = measureBell();
  function measureBell() {
    const base = nodes.Base;
    if (!base?.isSkinnedMesh) return null;
    mascot.updateWorldMatrix(true, true); base.skeleton.update();
    const toLocal = mascot.matrixWorld.clone().invert(), g = base.geometry, count = g.attributes.position.count;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, owners = ['Pelvis', 'Spine', 'Chest'].map(name => nodes[name]);
    const slots = owners.map(o => base.skeleton.bones.indexOf(o));
    const axis = new THREE.Vector3().setFromMatrixPosition(nodes.Spine.matrixWorld).applyMatrix4(toLocal);
    const v = new THREE.Vector3(), points = [];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < count; i++) {
      base.getVertexPosition(i, v).applyMatrix4(base.matrixWorld).applyMatrix4(toLocal);
      const w = [0, 0, 0];
      for (let j = 0; j < 4; j++) { const k = slots.indexOf(si.getComponent(i, j)); if (k >= 0) w[k] += sw.getComponent(i, j); }
      points.push({ y: v.y, r: Math.hypot(v.x - axis.x, v.z - axis.z), a: Math.atan2(v.x - axis.x, v.z - axis.z), w });
      lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
    }
    const band = .05, sectors = 36, bands = Math.floor((hi - lo) / band) + 1;
    const radius = new Float32Array(bands * sectors).fill(-1), sums = Array.from({ length: bands }, () => [0, 0, 0, 0]);
    const sectorOf = a => ((Math.floor((a + Math.PI) / (2 * Math.PI) * sectors) % sectors) + sectors) % sectors;
    for (const p of points) {
      const b = Math.min(bands - 1, Math.floor((p.y - lo) / band)), cell = b * sectors + sectorOf(p.a);
      radius[cell] = Math.max(radius[cell], p.r);
      for (let k = 0; k < 3; k++) sums[b][k] += p.w[k];
      sums[b][3]++;
    }
    // Bands between the mesh's rings hold no vertex: interpolate each sector
    // along the height from its nearest measured bands.
    for (let s = 0; s < sectors; s++) {
      const known = []; for (let b = 0; b < bands; b++) if (radius[b * sectors + s] >= 0) known.push(b);
      for (let b = 0; b < bands; b++) {
        if (radius[b * sectors + s] >= 0) continue;
        const below = known.filter(k => k < b).at(-1), above = known.find(k => k > b);
        const rb = below === undefined ? null : radius[below * sectors + s], ra = above === undefined ? null : radius[above * sectors + s];
        radius[b * sectors + s] = rb === null ? ra : ra === null ? rb : rb + (ra - rb) * (b - below) / (above - below);
      }
    }
    const weights = sums.map(([p, sp, c, n]) => n ? [p / n, sp / n, c / n] : null);
    for (let b = 0; b < bands; b++) if (!weights[b]) weights[b] = weights.slice(0, b).reverse().find(Boolean) || weights.slice(b).find(Boolean);
    const restBones = owners.map(o => toLocal.clone().multiply(o.matrixWorld).invert());
    return { lo, hi, band, sectors, bands, radius, weights, axis, owners, restBones };
  }
  function bellRadius(y, a) {
    const { lo, band, sectors, bands, radius } = bell;
    const fb = THREE.MathUtils.clamp((y - lo) / band - .5, 0, bands - 1), b0 = Math.floor(fb), b1 = Math.min(bands - 1, b0 + 1), tb = fb - b0;
    const fs = (a + Math.PI) / (2 * Math.PI) * sectors - .5, s0 = Math.floor(fs), ts = fs - s0;
    const at = (b, s) => radius[b * sectors + (((s % sectors) + sectors) % sectors)];
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(b0, s0), at(b0, s0 + 1), ts), THREE.MathUtils.lerp(at(b1, s0), at(b1, s0 + 1), ts), tb);
  }
  // The jacket's blended deformation (Mascot-local) for a rest height.
  const deformations = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
  function bellDeformations() {
    mascot.updateWorldMatrix(true, false);
    const inverse = mascot.matrixWorld.clone().invert();
    bell.owners.forEach((o, i) => { o.updateWorldMatrix(true, false); deformations[i].copy(inverse).multiply(o.matrixWorld).multiply(bell.restBones[i]); });
  }
  function bellMatrix(y, out = new THREE.Matrix4()) {
    const b = THREE.MathUtils.clamp(Math.floor((y - bell.lo) / bell.band), 0, bell.bands - 1), w = bell.weights[b];
    out.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let i = 0; i < 3; i++) for (let e = 0; e < 16; e++) out.elements[e] += w[i] * deformations[i].elements[e];
    return out;
  }
  // A world point in the jacket's rest frame (Mascot-local, unscaled): the
  // inverse of the jacket's blended deformation at the point's rest height.
  const blended = new THREE.Matrix4();
  function bellRest(point) {
    bellDeformations();
    const local = mascot.worldToLocal(point.clone()), p = local.clone();
    for (let k = 0; k < 3; k++) p.copy(local).applyMatrix4(bellMatrix(p.y, blended).invert());
    return p;
  }
  const bellWorld = p => { bellDeformations(); return mascot.localToWorld(p.clone().applyMatrix4(bellMatrix(p.y))); };
  // The height whose surface radius bounds a rest-frame point: its own inside
  // the bell, the hem's just under it (the skirt), none far below or above.
  function bellHeight(y) {
    return y < bell.lo ? (y < bell.lo - BELL_ROUTE.skirt ? null : bell.lo + .01) : y > bell.hi ? null : y;
  }
  // Cylindrical coordinates about the bell's axis in its rest frame.
  function bellPolar(point) {
    const p = bellRest(point);
    return { y: p.y, r: Math.hypot(p.x - bell.axis.x, p.z - bell.axis.z), t: Math.atan2(p.x - bell.axis.x, p.z - bell.axis.z) };
  }
  // Route the wrist around the jacket in rest-frame cylindrical coordinates.
  // Rise to hem height before approaching the tray so the arm clears the jacket
  // during the squat. Pin both ends to correct rest-frame conversion error.
  function bellRoute(from, to, a) {
    if (!bell) return from.clone().lerp(to, a);
    const A = bellPolar(from), B = bellPolar(to), turn = wrap(B.t - A.t), k = BELL_ROUTE;
    const at = s => {
      const u = 1 - s, bez = (p0, p1, p2, p3) => u * u * u * p0 + 3 * s * u * u * p1 + 3 * s * s * u * p2 + s * s * s * p3;
      const t = bez(A.t, A.t, A.t + turn * (1 - k.lead), A.t + turn), y = bez(A.y, A.y + k.rise, B.y + k.rise, B.y), r = bez(A.r, A.r, B.r, B.r);
      const height = bellHeight(y);
      let radius = r;
      if (height !== null) {
        const floor = bellRadius(height, t) + k.wrist / placement.scale, x = (r - floor) / k.soft;
        radius = r + (floor + k.soft * (x > 30 ? x : Math.log1p(Math.exp(x))) - r) * (1 - s ** 8);
      }
      return bellWorld(new THREE.Vector3(bell.axis.x + radius * Math.sin(t), y, bell.axis.z + radius * Math.cos(t)));
    };
    return at(a).addScaledVector(from.clone().sub(at(0)), 1 - a).addScaledVector(to.clone().sub(at(1)), a);
  }
  // Empty-handed arms: wrist targets and elbow poles live in the chest's rest
  // frame, so relaxed arms follow the torso's sway, lean and crouch. Every arm
  // solve starts from the rest locals, giving one consistent twist reference
  // across clips and segments. The relaxed wrist is straightened
  // (RELAXED_WRIST) from the carton grip's 39 degree bend.
  const deg = THREE.MathUtils.degToRad;
  const sideBell = bell ? Math.max(bellRadius(-.95, Math.PI / 2), bellRadius(-.95, -Math.PI / 2)) : 1.16;
  const tailoredJacket = sideBell < 1.02;
  const shortArms = arms.R.lengthA + arms.R.lengthB < 1.38;
  const P = tailoredJacket ? FAST_PACE : PACE;
  const R = tailoredJacket ? FAST_RUN : RUN;
  let throwCarry = null;
  let lipExpr = { smile: 0, smirk: 0, effort: 0 };
  const restArm = {}, relaxed = {}, runArm = {};
  const chestRest = nodes.Chest.matrixWorld.clone(), chestRestQ = wq(nodes.Chest);
  // Frog frame (rest) -> the chest's own frame: running arm targets ride on the leaning, twisting chest.
  const frogToChest = chestRest.clone().invert().multiply(mascot.matrixWorld), frogToChestQ = chestRestQ.clone().invert().multiply(wq(mascot));
  function armPlane(side, abductDeg, swingDeg, bendDeg, foreAbductDeg) {
    const s = side === 'L' ? 1 : -1, ab = deg(abductDeg), sw = deg(swingDeg), fa = deg(foreAbductDeg), fAng = deg(swingDeg + bendDeg);
    const upper = new THREE.Vector3(s * Math.sin(ab), -Math.cos(sw) * Math.cos(ab), Math.sin(sw) * Math.cos(ab)).normalize();
    const fore = new THREE.Vector3(s * Math.sin(fa), -Math.cos(fAng) * Math.cos(fa), Math.sin(fAng) * Math.cos(fa)).normalize();
    const elbow = runArm[side].shoulder.clone().addScaledVector(upper, arms[side].lengthA);
    const wrist = elbow.clone().addScaledVector(fore, arms[side].lengthB);
    const line = wrist.clone().sub(runArm[side].shoulder).normalize(), pole = elbow.clone().sub(runArm[side].shoulder);
    return { wrist, pole: pole.addScaledVector(line, -pole.dot(line)).normalize() };
  }
  const relaxedRestFrog = {};
  for (const side of ['L', 'R']) {
    restArm[side] = ARM_CHAIN[side].map(name => nodes[name].quaternion.clone());
    runArm[side] = { shoulder: new THREE.Vector3().fromArray(contract.skeleton.joints[`UpperArm.${side}`].head) };
    const joint = name => contract.skeleton.joints[name];
    const forearmDir = new THREE.Vector3().fromArray(joint(`Forearm.${side}`).tail).sub(new THREE.Vector3().fromArray(joint(`Forearm.${side}`).head)).normalize();
    const handDir = new THREE.Vector3().fromArray(joint(`Hand.${side}`).tail).sub(new THREE.Vector3().fromArray(joint(`Hand.${side}`).head)).normalize();
    const straighten = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(handDir, forearmDir), RELAXED_WRIST);
    const handWorld = straighten.multiply(wq(nodes[`Hand${side}`]));
    const rel = tailoredJacket
      ? armPlane(side, RELAXED_TAILORED.abduct, RELAXED_TAILORED.swing, RELAXED_TAILORED.bend, RELAXED_TAILORED.foreAbduct)
      : { wrist: RELAXED[side].wrist.clone(), pole: RELAXED[side].pole.clone().normalize() };
    relaxedRestFrog[side] = rel;
    relaxed[side] = {
      wrist: rel.wrist.clone().applyMatrix4(mascot.matrixWorld).applyMatrix4(chestRest.clone().invert()),
      pole: rel.pole.clone().normalize().applyQuaternion(wq(mascot)).applyQuaternion(chestRestQ.clone().invert()),
      hand: wq(nodes[`Forearm${side}`]).invert().multiply(handWorld),
    };
  }
  const scaleThrow = (side, pts) => {
    if (!shortArms) return pts;
    const sh = runArm[side].shoulder, scale = (arms[side].lengthA + arms[side].lengthB) / (side === 'L' ? 1.4214 : 1.5034);
    return pts.map((p, idx) => {
      if (idx === 0 || idx === pts.length - 1) return p;
      return [sh.x + (p[0] - sh.x) * scale, sh.y + (p[1] - sh.y) * scale, sh.z + (p[2] - sh.z) * scale];
    });
  };
  const throwSpec = tailoredJacket ? compileThrow({
    ...THROW,
    L: {
      ...THROW.L,
      phases: [
        THROW.L.phases[0],
        {
          t: [.16, 1.16],
          points: scaleThrow('L', [[.621, -.100, .730], [.92, .05, 1.10], [1.073, .086, 1.361], [1.269, .026, 1.401], [1.35, -.08, 1.34],
            [1.30, -.64, 1.06], [1.18, -1.10, .60], relaxedRestFrog.L.wrist.toArray()]),
          speed: THROW.L.phases[1].speed,
        },
      ],
    },
    R: {
      ...THROW.R,
      phases: [{
        t: [0, 1.02],
        points: scaleThrow('R', [[-.395, -.200, .951], [-.78, -.50, 1.00], [-1.06, -.88, .70], [-1.16, -1.20, .44], relaxedRestFrog.R.wrist.toArray()]),
        speed: THROW.R.phases[0].speed,
      }],
    },
  }) : THROW_COMPILED;
  const pressHand = nodes.Hand;
  const rightJoint = pressHand.skeleton.bones.indexOf(nodes.HandR);
  const indices = pressHand.geometry.attributes.skinIndex, weights = pressHand.geometry.attributes.skinWeight;
  // Rigid palm/finger vertices give a real contact support point. A marker
  // alone cannot detect a fingertip or heel of the palm crossing the key face.
  const rightVertices = [];
  for (let i = 0; i < indices.count; i++) {
    let influence = 0;
    for (let j = 0; j < 4; j++) if (indices.getComponent(i, j) === rightJoint) influence += weights.getComponent(i, j);
    if (influence > .98) rightVertices.push(i);
  }
  // Palm/finger vertices are rigidly bound to HandR. Cache them in HandR's local
  // coordinates via one exact rigid bind-to-bone matrix (skipping 54,112 startup
  // getVertexPosition skinning evaluations!) and, when the model provides an exact
  // prebaked extreme-vertex palmHull (~550 verts vs 3,382), query only the hull.
  let rigidPalm = true;
  for (let k = 0; k < rightVertices.length; k++) {
    const index = rightVertices[k];
    let influence = 0;
    for (let j = 0; j < 4; j++) if (indices.getComponent(index, j) === rightJoint) influence += weights.getComponent(index, j);
    if (influence < .999999) { rigidPalm = false; break; }
  }
  const influences = pressHand.morphTargetInfluences, savedInfluences = influences ? influences.slice() : null;
  const hullSpec = Array.isArray(pressHand.userData?.palmHull) && pressHand.userData.palmHull.length > 0 ? pressHand.userData.palmHull : null;
  const palmIndices = rigidPalm && hullSpec ? hullSpec : rightVertices;
  let palmPoints = [], palmShapes = [];
  if (rigidPalm) {
    pressHand.updateWorldMatrix(true, false);
    nodes.HandR.updateWorldMatrix(true, false);
    const bindToHandR = new THREE.Matrix4()
      .copy(nodes.HandR.matrixWorld).invert()
      .multiply(pressHand.matrixWorld)
      .multiply(pressHand.bindMatrixInverse)
      .multiply(pressHand.skeleton.bones[rightJoint].matrixWorld)
      .multiply(pressHand.skeleton.boneInverses[rightJoint])
      .multiply(pressHand.bindMatrix);
    const bindToHandR3 = new THREE.Matrix3().setFromMatrix4(bindToHandR);
    const posAttr = pressHand.geometry.attributes.position;
    const morphPosList = pressHand.geometry.morphAttributes.position || [];
    palmPoints = palmIndices.map(index => new THREE.Vector3().fromBufferAttribute(posAttr, index).applyMatrix4(bindToHandR));
    if (influences) {
      for (let k = 0; k < influences.length; k++) {
        const mAttr = morphPosList[k];
        if (!mAttr) continue;
        let hasDelta = false;
        for (let j = 0; j < palmIndices.length; j++) {
          const idx = palmIndices[j];
          const dx = mAttr.getX(idx), dy = mAttr.getY(idx), dz = mAttr.getZ(idx);
          if (dx * dx + dy * dy + dz * dz > 1e-14) { hasDelta = true; break; }
        }
        if (!hasDelta) continue;
        const delta = palmIndices.map(idx => new THREE.Vector3().fromBufferAttribute(mAttr, idx).applyMatrix3(bindToHandR3));
        palmShapes.push({ k, delta });
      }
    }
  } else {
    if (influences) influences.fill(0);
    const handPoint = index => {
      const point = new THREE.Vector3(); pressHand.getVertexPosition(index, point);
      return nodes.HandR.worldToLocal(point.applyMatrix4(pressHand.matrixWorld));
    };
    palmPoints = rightVertices.map(index => handPoint(index));
    if (influences) {
      for (let k = 0; k < influences.length; k++) {
        influences[k] = 1;
        const delta = rightVertices.map((index, j) => handPoint(index).sub(palmPoints[j]));
        influences[k] = 0;
        if (delta.some(d => d.lengthSq() > 1e-14)) palmShapes.push({ k, delta });
      }
      influences.splice(0, savedInfluences.length, ...savedInfluences);
    }
  }
  // Pose-space arm shapes (ARM_SHAPES), when the model carries them: each
  // side's carton-hold elbow bend (the bind pose, where every key is 0), the
  // key bends, and what each hand is doing (1 = empty and relaxed).
  const shapeSpec = pressHand.userData?.armShapes, shapeIndex = pressHand.morphTargetDictionary || {};
  const shapes = shapeSpec && ARM_SHAPES.every(name => name in shapeIndex) ? (() => {
    const joint = name => new THREE.Vector3().fromArray(contract.skeleton.joints[name].head);
    const hold = Object.fromEntries(['L', 'R'].map(side => [side, THREE.MathUtils.radToDeg(joint(`Forearm.${side}`).sub(joint(`UpperArm.${side}`))
      .angleTo(joint(`Hand.${side}`).sub(joint(`Forearm.${side}`))))]));
    const wrist = ['WristRelax.L', 'WristRelax.R'].every(n => n in shapeIndex) ? { L: shapeIndex['WristRelax.L'], R: shapeIndex['WristRelax.R'] } : null;
    const fingerDyn = ['HandCurl.L', 'HandCurl.R', 'HandOpen.L', 'HandOpen.R'].every(n => n in shapeIndex)
      ? { curl: { L: shapeIndex['HandCurl.L'], R: shapeIndex['HandCurl.R'] }, open: { L: shapeIndex['HandOpen.L'], R: shapeIndex['HandOpen.R'] } }
      : null;
    const point = 'HandPoint.R' in shapeIndex ? shapeIndex['HandPoint.R'] : -1;
    const pointTip = Array.isArray(shapeSpec.pointTip) ? new THREE.Vector3().fromArray(shapeSpec.pointTip) : null;
    const pointDir = Array.isArray(shapeSpec.pointDir) ? new THREE.Vector3().fromArray(shapeSpec.pointDir).normalize() : null;
    return { index: Object.fromEntries(ARM_SHAPES.map(name => [name, shapeIndex[name]])), wrist, fingerDyn, point, pointTip, pointDir, hold, relax: shapeSpec.keyBends.ArmRelax, bend: shapeSpec.keyBends.ArmBend };
  })() : null;
  // The sleeves' elbow correctives (the arm-review derivative's Sleeves mesh): the carton-hold sleeve bows
  // over the 102 degree elbow; as an elbow opens, its sleeve relaxes toward its own chord with the same
  // weights as ArmRelax / ArmBend (exactly 0 at the hold's own bend), so cuff and forearm stay together.
  const sleeveMesh = nodes.Sleeves, sleeveDict = sleeveMesh?.morphTargetDictionary || {};
  const sleeves = shapes && SLEEVE_SHAPES.every(name => name in sleeveDict) ? Object.fromEntries(SLEEVE_SHAPES.map(name => [name, sleeveDict[name]])) : null;
  // The shoulder correctives' drive: each reference point (Sleeves mesh space) carried by its upper arm's skinning
  // matrix, then brought back through the chest's (skinned point -> chest rest frame -> mesh space); its height change
  // over the rise it has at the reference pose. Models without the keys are posed exactly as before.
  const shoulderSpec = sleeveMesh?.userData?.sleeveShapes?.shoulder;
  const shoulder = sleeves && shoulderSpec && sleeveMesh.isSkinnedMesh
    && Object.values(SHOULDER_SHAPES).every(name => ['L', 'R'].every(side => `${name}.${side}` in sleeveDict)) ? (() => {
    const skeleton = sleeveMesh.skeleton, joint = name => { const i = skeleton.bones.indexOf(nodes[name]); return { bone: skeleton.bones[i], inverse: skeleton.boneInverses[i] }; };
    const ramp = shoulderSpec.ramp, max = shoulderSpec.max;
    return { chest: joint('Chest'), upper: { L: joint('UpperArmL'), R: joint('UpperArmR') }, bind: sleeveMesh.bindMatrix.clone(), unbind: sleeveMesh.bindMatrix.clone().invert(),
      parts: Object.entries(SHOULDER_SHAPES).flatMap(([part, name]) => ['L', 'R'].map(side => ({ side, index: sleeveDict[`${name}.${side}`],
        point: new THREE.Vector3().fromArray(shoulderSpec[part][side].point), rise: shoulderSpec[part][side].rise }))),
      // 0 until the part starts to rise, C1 into a linear response, exactly 1 at the reference pose
      weight: r => Math.min(max, r <= 0 ? 0 : (r < ramp ? r * r / (2 * ramp) : r - ramp / 2) / (1 - ramp / 2)) };
  })() : null;
  const shoulderChest = new THREE.Matrix4(), shoulderArm = new THREE.Matrix4(), shoulderPoint = new THREE.Vector3();
  // The rise of each shoulder corrective's reference point in the current pose (frog units, Sleeves mesh space).
  function applyShoulderRises() {
    shoulderChest.multiplyMatrices(shoulder.chest.bone.matrixWorld, shoulder.chest.inverse).invert();
    for (const part of shoulder.parts) {
      const upper = shoulder.upper[part.side];
      shoulderArm.copy(shoulder.unbind).multiply(shoulderChest).multiply(upper.bone.matrixWorld).multiply(upper.inverse).multiply(shoulder.bind);
      const rise = shoulderPoint.copy(part.point).applyMatrix4(shoulderArm).y - part.point.y;
      sleeveMesh.morphTargetInfluences[part.index] = shoulder.weight(rise / part.rise);
    }
  }
  const handRelax = { L: 0, R: 0 }, armFree = { L: 0, R: 0 };
  const handCurl = { L: 0, R: 0 }, handOpen = { L: 0, R: 0 }, handWrist = { L: [0, 0], R: [0, 0] };
  // C2 quintic ramp and stateless dynamic hand-row helpers (active only when HandCurl/HandOpen exist).
  const handRamp = (a, b, x) => { const u = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return u ** 3 * (10 + u * (-15 + 6 * u)); };
  const HAND_EMPTY = [1, .18, 0, 0, 0];
  const mixRow = (a, b, k) => a.map((x, i) => x + k * (b[i] - x));
  const pressFree = a => 1 - handRamp(.12, .88, a);
  const setHandRow = (side, row) => {
    const f = THREE.MathUtils.clamp(row[0], 0, 1), g = f * f;
    handRelax[side] = f;
    handCurl[side] = g * row[1];
    handOpen[side] = g * row[2];
    handWrist[side] = [g * row[3], g * row[4]];
  };
  const handBreath = (side, t) => {
    const s = Math.sin(2 * Math.PI * t / 2.9 + (side === 'L' ? 0 : 1.1));
    return [1, .18 + .09 * s, 0, .8 * s, 0];
  };
  function travelHandRow(side, segment, t) {
    const D = segment.duration, sign = side === 'R' ? 1 : -1;
    const width = Math.min(.22, D / 2);
    const envelope = handRamp(.10, .50, D) * handRamp(0, width, t) * handRamp(0, width, D - t);
    let row = mixRow(HAND_EMPTY, handBreath(side, t), envelope);
    if (segment.gait === 'run') {
      const h = segment.handHalfPeriod || .25;
      const phaseAt = offset => {
        const p = runPhase(segment, Math.max(0, t - offset * 2 * h));
        return sign * (p.previous.side === 'L' ? 1 : -1) * Math.cos(Math.PI * p.phase);
      };
      const d = phaseAt(.10), b = (1 - d) / 2, m = runTravel(segment, t).moving;
      row = mixRow(row, [1, .10 + .58 * (1 - b), .14 * b * b, 2.8 * d, sign * 1.1 * phaseAt(.08)], m);
    }
    if (segment.pickupLead) {
      const wL = handRamp(D - TRAY_APPROACH.leadTime, D, t), a = TRAY_APPROACH.lead * wL;
      row = mixRow(row, [1, .18 * (1 - a), .82 * a, 0, 0], wL);
    }
    if (side === 'R' && segment.pressLead) {
      const lead = segment.type === 'settle' ? PRESS_LEAD : PRESS_LEAD * handRamp(D - LEAD_TIME, D, t);
      const fade = segment.type === 'settle' ? 1 : handRamp(D - LEAD_TIME - .18, D - LEAD_TIME, t);
      row = mixRow(row, HAND_EMPTY, fade);
      row[0] = pressFree(lead);
      row[1] *= 1 - fade;
    }
    return row;
  }
  function applyWristFollow(side) {
    if (!shapes?.fingerDyn) return;
    const [fp, fr] = handWrist[side];
    if (Math.abs(fp) < 1e-6 && Math.abs(fr) < 1e-6) return;
    const node = nodes[`Hand${side}`];
    if (Math.abs(fp) >= 1e-6) node.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(flexAxis[side], deg(fp)));
    if (Math.abs(fr) >= 1e-6) node.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(devAxis[side], deg(fr)));
  }
  // Most states: a hand that is empty is also a free arm.
  const setHands = (L, R = L) => {
    handRelax.L = armFree.L = L; handRelax.R = armFree.R = R;
    handCurl.L = shapes?.fingerDyn ? L * L * .18 : 0; handCurl.R = shapes?.fingerDyn ? R * R * .18 : 0;
    handOpen.L = handOpen.R = 0; handWrist.L = [0, 0]; handWrist.R = [0, 0];
  };
  const upperArmDirection = new THREE.Vector3(), forearmDirection = new THREE.Vector3(), elbowPosition = new THREE.Vector3();
  function applyShapes() {
    if (!shapes) return;
    const w = pressHand.morphTargetInfluences;
    for (const side of ['L', 'R']) {
      elbowPosition.setFromMatrixPosition(nodes[`Forearm${side}`].matrixWorld);
      upperArmDirection.setFromMatrixPosition(nodes[`UpperArm${side}`].matrixWorld).subVectors(elbowPosition, upperArmDirection);
      forearmDirection.setFromMatrixPosition(nodes[`Hand${side}`].matrixWorld).sub(elbowPosition);
      const bend = THREE.MathUtils.radToDeg(upperArmDirection.angleTo(forearmDirection)), hold = shapes.hold[side];
      // 0 at the hold (with 1e-3 deg deadzone against JSON rounding), 1 at the 74 degree key; then over to the 42 degree key.
      const toBend = hold - bend < 1e-3 ? 0 : THREE.MathUtils.smoothstep(hold - bend, 0, hold - shapes.bend);
      const toRelax = THREE.MathUtils.smoothstep(shapes.bend - bend, 0, shapes.bend - shapes.relax);
      w[shapes.index[`ArmRelax.${side}`]] = toRelax;
      w[shapes.index[`ArmBend.${side}`]] = toBend - toRelax;
      if (sleeves) {
        sleeveMesh.morphTargetInfluences[sleeves[`SleeveRelax.${side}`]] = toRelax;
        sleeveMesh.morphTargetInfluences[sleeves[`SleeveBend.${side}`]] = toBend - toRelax;
      }
      w[shapes.index[`HandRelax.${side}`]] = THREE.MathUtils.clamp(handRelax[side], 0, 1);
      w[shapes.index[`ArmLine.${side}`]] = THREE.MathUtils.clamp(armFree[side], 0, 1);
      if (shapes.wrist) w[shapes.wrist[side]] = THREE.MathUtils.clamp(handRelax[side], 0, 1);
      if (shapes.fingerDyn) {
        w[shapes.fingerDyn.curl[side]] = THREE.MathUtils.clamp(handCurl[side], 0, 1);
        w[shapes.fingerDyn.open[side]] = THREE.MathUtils.clamp(handOpen[side], 0, 1);
      }
    }
    if (shoulder) applyShoulderRises();
  }
  // The throw's wrist flex axis (+ turns toward palm), deviation axis (palm normal),
  // and the carton hold's own elbow swivel (its first key).
  const flexAxis = {}, devAxis = {}, throwSwivel = {};
  mascot.updateWorldMatrix(true, true);
  for (const side of ['L', 'R']) {
    const j = contract.skeleton.joints[`Hand.${side}`], mq = wq(mascot);
    const dir = new THREE.Vector3().fromArray(j.tail).sub(new THREE.Vector3().fromArray(j.head)).applyQuaternion(mq).normalize();
    flexAxis[side] = dir.cross(PALM[side].clone().applyQuaternion(mq)).normalize().applyQuaternion(wq(nodes[`Hand${side}`]).invert());
    devAxis[side] = PALM[side].clone().applyQuaternion(mq).normalize().applyQuaternion(wq(nodes[`Hand${side}`]).invert()).normalize();
    const holdSwivel = THREE.MathUtils.radToDeg(swivelOf(side, wp(nodes[`Hand${side}`]), bendOf(arms[side])));
    const relTargetW = relaxedRestFrog[side].wrist.clone().applyMatrix4(mascot.matrixWorld);
    const relPoleW = relaxedRestFrog[side].pole.clone().applyQuaternion(wq(mascot));
    const relSwivel = THREE.MathUtils.radToDeg(swivelOf(side, relTargetW, relPoleW));
    throwSwivel[side] = throwSpec[side].swivel.map(([t, v]) => [t, v ?? holdSwivel]);
    if (tailoredJacket) throwSwivel[side][throwSwivel[side].length - 1][1] = relSwivel;
  }
  const palmPoint = new THREE.Vector3();
  const _m3Palm = new THREE.Matrix3(), _vPalmNormal = new THREE.Vector3(), _vPalmOrigin = new THREE.Vector3();
  const _activePalmShapes = [];
  function palmClearance(target, normal) {
    if (rigidPalm) {
      nodes.HandR.updateWorldMatrix(true, false);
      _m3Palm.setFromMatrix4(nodes.HandR.matrixWorld).transpose();
      _vPalmNormal.copy(normal).applyMatrix3(_m3Palm);
      nodes.HandR.getWorldPosition(_vPalmOrigin);
      const origin = _vPalmOrigin.sub(target).dot(normal);
      _activePalmShapes.length = 0;
      for (let i = 0; i < palmShapes.length; i++) {
        const s = palmShapes[i];
        if (Math.abs(influences[s.k]) > 1e-8) _activePalmShapes.push(s);
      }
      let distance = Infinity;
      const nAct = _activePalmShapes.length;
      for (let j = 0; j < palmPoints.length; j++) {
        palmPoint.copy(palmPoints[j]);
        for (let a = 0; a < nAct; a++) {
          const s = _activePalmShapes[a];
          palmPoint.addScaledVector(s.delta[j], influences[s.k]);
        }
        const d = palmPoint.dot(_vPalmNormal) + origin;
        if (d < distance) distance = d;
      }
      return distance;
    }
    pressHand.skeleton.update();
    let distance = Infinity;
    for (const index of rightVertices) {
      pressHand.getVertexPosition(index, palmPoint).applyMatrix4(pressHand.matrixWorld);
      const d = palmPoint.sub(target).dot(normal);
      if (d < distance) distance = d;
    }
    return distance;
  }
  function chain(a, b, c, pole) {
    const upper = nodes[a], lower = nodes[b], end = nodes[c];
    const frame = a.startsWith('Upper') ? nodes.Chest : nodes.Root;
    const direction = wp(end).sub(wp(upper)).normalize(), bend = wp(lower).sub(wp(upper));
    bend.addScaledVector(direction, -bend.dot(direction));
    if (bend.lengthSq() > 1e-8) pole.copy(bend.normalize());
    return { upper, lower, end, pole, frame, frameRestInverse: wq(frame).invert(),
      lengthA: wp(upper).distanceTo(wp(lower)), lengthB: wp(lower).distanceTo(wp(end)) };
  }
  const _qWInv = new THREE.Quaternion(), _qWNode = new THREE.Quaternion(), _qPoint = new THREE.Quaternion();
  const _vSolveA = new THREE.Vector3(), _vSolveOldB = new THREE.Vector3(), _vSolveScale = new THREE.Vector3();
  const _vSolveDir = new THREE.Vector3(), _vSolvePole = new THREE.Vector3(), _vSolveElbow = new THREE.Vector3();
  const _vSolveB = new THREE.Vector3(), _vSolveEnd = new THREE.Vector3(), _vSolveEndCur = new THREE.Vector3();
  const _qSolveFrame = new THREE.Quaternion(), _qSolveLocal = new THREE.Quaternion(), _qSolveDelta = new THREE.Quaternion(), _qSolveTwist = new THREE.Quaternion();
  function worldQuaternion(node, q) {
    node.parent.getWorldQuaternion(_qWInv).invert();
    node.quaternion.copy(_qWInv.multiply(q));
    node.updateWorldMatrix(false, true);
  }
  function pointBone(node, from, to) {
    _qPoint.setFromUnitVectors(from.normalize(), to.normalize());
    node.getWorldQuaternion(_qWNode);
    worldQuaternion(node, _qPoint.multiply(_qWNode));
  }
  // shareTwist = false keeps the forearm's current roll (a small correction of
  // an already-solved arm must not twist the forearm a second time).
  function solve(chain, target, orientation, poleWorld, shareTwist = true) {
    chain.upper.updateWorldMatrix(true, true);
    chain.upper.getWorldPosition(_vSolveA);
    chain.lower.getWorldPosition(_vSolveOldB);
    mascot.getWorldScale(_vSolveScale);
    const scale = _vSolveScale.x;
    const l1 = chain.lengthA * scale, l2 = chain.lengthB * scale;
    const requested = _vSolveDir.copy(target).sub(_vSolveA).length();
    const distance = THREE.MathUtils.clamp(requested, Math.abs(l1 - l2) + .002, l1 + l2 - .004);
    if (requested < 1e-8) return requested;
    _vSolveDir.divideScalar(requested);
    if (poleWorld) {
      _vSolvePole.copy(poleWorld).normalize();
    } else {
      chain.frame.updateWorldMatrix(true, false);
      chain.frame.getWorldQuaternion(_qSolveFrame).multiply(chain.frameRestInverse);
      _vSolvePole.copy(chain.pole).applyQuaternion(_qSolveFrame).normalize();
    }
    _vSolvePole.addScaledVector(_vSolveDir, -_vSolvePole.dot(_vSolveDir));
    if (_vSolvePole.lengthSq() < 1e-8) _vSolvePole.set(0, 0, 1).addScaledVector(_vSolveDir, -_vSolveDir.z);
    _vSolvePole.normalize();
    const along = (l1 * l1 + distance * distance - l2 * l2) / (2 * distance);
    _vSolveElbow.copy(_vSolveA).addScaledVector(_vSolveDir, along).addScaledVector(_vSolvePole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    pointBone(chain.upper, _vSolveOldB.sub(_vSolveA), _vSolveElbow.sub(_vSolveA));
    chain.lower.getWorldPosition(_vSolveB);
    chain.end.getWorldPosition(_vSolveEndCur);
    _vSolveEnd.copy(_vSolveA).addScaledVector(_vSolveDir, distance);
    pointBone(chain.lower, _vSolveEndCur.sub(_vSolveB), _vSolveEnd.sub(_vSolveB));
    if (orientation && chain.twistShare && shareTwist) {
      chain.lower.getWorldQuaternion(_qSolveLocal).invert().multiply(orientation);
      _qSolveDelta.copy(chain.endRest).invert().multiply(_qSolveLocal);
      const angle = 2 * Math.atan2(_qSolveDelta.y, _qSolveDelta.w);
      if (Math.abs(angle) > 1e-6) {
        chain.lower.quaternion.multiply(_qSolveTwist.setFromAxisAngle(Y, wrap(angle) * chain.twistShare));
        chain.lower.updateWorldMatrix(false, true);
      }
    }
    if (orientation) worldQuaternion(chain.end, orientation);
    return Math.max(0, requested - distance);
  }
  const readArm = side => ARM_CHAIN[side].map(name => nodes[name].quaternion.clone());
  function writeArm(side, locals) {
    ARM_CHAIN[side].forEach((name, i) => nodes[name].quaternion.copy(locals[i]));
    nodes[ARM_CHAIN[side][0]].updateWorldMatrix(false, true);
  }
  // Bind palm normals in each hand bone's local frame so empty hands can roll
  // their palms cleanly inward (and slightly back toward the thigh, thumbs
  // forward) with 50/50 forearm-wrist twist sharing instead of inheriting the
  // carton hold's asymmetric supinated roll.
  const palmLocal = {};
  const RELAXED_PALM_BACK = deg(10), RELAXED_MAX_ROLL = deg(60);
  for (const side of ['L', 'R']) {
    palmLocal[side] = PALM[side].clone().normalize().applyQuaternion(wq(mascot)).applyQuaternion(wq(nodes[`Hand${side}`]).invert());
  }
  const _qEmptyH = new THREE.Quaternion(), _qEmptyL = new THREE.Quaternion(), _qEmptyChest = new THREE.Quaternion(), _qEmptyRoll = new THREE.Quaternion();
  const _vEmptyAxis = new THREE.Vector3(), _vEmptyLo = new THREE.Vector3(), _vEmptyTarget = new THREE.Vector3(), _vEmptyP = new THREE.Vector3(), _vEmptyCross = new THREE.Vector3();
  function orientEmpty(side, weight = 1) {
    if (!tailoredJacket || weight <= 0) return;
    const c = arms[side];
    c.end.getWorldQuaternion(_qEmptyH); c.lower.getWorldQuaternion(_qEmptyL);
    c.end.getWorldPosition(_vEmptyAxis); c.lower.getWorldPosition(_vEmptyLo);
    _vEmptyAxis.sub(_vEmptyLo).normalize();
    const lat = side === 'L' ? 1 : -1;
    nodes.Chest.getWorldQuaternion(_qEmptyChest);
    _vEmptyTarget.set(-lat * Math.cos(RELAXED_PALM_BACK), 0, -Math.sin(RELAXED_PALM_BACK))
      .applyQuaternion(frogToChestQ).applyQuaternion(_qEmptyChest).projectOnPlane(_vEmptyAxis);
    _vEmptyP.copy(palmLocal[side]).applyQuaternion(_qEmptyH).projectOnPlane(_vEmptyAxis);
    if (Math.min(_vEmptyP.lengthSq(), _vEmptyTarget.lengthSq()) < 1e-10) return;
    _vEmptyCross.crossVectors(_vEmptyP, _vEmptyTarget);
    const roll = THREE.MathUtils.clamp(Math.atan2(_vEmptyAxis.dot(_vEmptyCross), _vEmptyP.dot(_vEmptyTarget)), -RELAXED_MAX_ROLL, RELAXED_MAX_ROLL) * weight;
    worldQuaternion(c.lower, _qEmptyRoll.setFromAxisAngle(_vEmptyAxis, FOREARM_TWIST * roll).multiply(_qEmptyL));
    worldQuaternion(c.end, _qEmptyRoll.setFromAxisAngle(_vEmptyAxis, roll).multiply(_qEmptyH));
  }
  // The relaxed pose for this torso pose, without disturbing the current arm.
  // swing moves the arm forward (+) or back along the body's facing.
  function relaxedLocals(side, swing = 0) {
    const saved = readArm(side), chest = nodes.Chest;
    writeArm(side, restArm[side]);
    nodes[`Hand${side}`].quaternion.copy(relaxed[side].hand);
    if (tailoredJacket && Math.abs(swing) > 1e-6) {
      const u = THREE.MathUtils.clamp(swing / ARM_SWING, -1, 1);
      const g = armPlane(side, RELAXED_TAILORED.abduct, RELAXED_TAILORED.swing + u * RELAXED_TAILORED.walkSwing,
        RELAXED_TAILORED.bend + u * RELAXED_TAILORED.walkBend, RELAXED_TAILORED.foreAbduct);
      solve(arms[side], g.wrist.applyMatrix4(frogToChest).applyMatrix4(chest.matrixWorld), null, g.pole.applyQuaternion(frogToChestQ).applyQuaternion(wq(chest)));
    } else {
      const target = relaxed[side].wrist.clone().applyMatrix4(chest.matrixWorld);
      if (swing) target.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(wq(mascot)), swing * placement.scale);
      solve(arms[side], target, null, relaxed[side].pole.clone().applyQuaternion(wq(chest)));
    }
    orientEmpty(side);
    const result = readArm(side);
    writeArm(side, saved);
    return result;
  }
  // Blend the current arm toward a target pose in local rotation space. Bone
  // lengths cannot change, and both ends of every blend are exact poses.
  function blendArm(side, locals, weight) {
    if (weight <= 0) return;
    const current = readArm(side);
    writeArm(side, weight >= 1 ? locals : current.map((q, i) => q.slerp(locals[i], weight)));
  }
  function relaxArms(weight, swing = 0) {
    if (weight <= 0) return;
    for (const side of ['L', 'R']) blendArm(side, relaxedLocals(side, side === 'R' ? swing : -swing), weight);
    mascot.updateWorldMatrix(true, true);
  }
  // Both arms through the re-authored throw (THROW) at authored time t, on
  // top of the clip's torso: each wrist on its spline (frog frame), the elbow
  // on its swivel, the hand from the carton grip to the straight relaxed hand
  // (open) with the keyed wrist flex; the arms meet the relaxed pose exactly by
  // THROW.settle. Sets the empty hands' relaxation (handRelax).
  // The wrists (frog frame) and elbow swivels of a held drink's grip at a sip
  // lift, from the rest arm and the current torso (drinkPose / holdMatrix).
  function gripPoses(lift, profile) {
    const saved = { L: readArm('L'), R: readArm('R') }, toFrog = mascot.matrixWorld.clone().invert(), out = {};
    for (const l of [0, lift]) {
      writeArm('L', restArm.L); writeArm('R', restArm.R); mascot.updateWorldMatrix(true, true);
      if (l > 0) drinkPose(l, profile); else holdMatrix(authoredDrinkMatrix());
      const pose = out[l > 0 ? 'sip' : 'hold'] = { locals: { L: readArm('L'), R: readArm('R') } };
      for (const side of ['L', 'R']) {
        const w = wp(nodes[`Hand${side}`]);
        pose[side] = { wrist: w.clone().applyMatrix4(toFrog), swivel: swivelOf(side, w, bendOf(arms[side])) };
      }
    }
    writeArm('L', saved.L); writeArm('R', saved.R); mascot.updateWorldMatrix(true, true);
    return out;
  }
  function throwArms(t) {
    // Back pressed mid-sip: the drink is up at the mouth. The wrist paths and
    // elbow swivels start from that sip pose and ease onto the throw's own by
    // THROW.sipBlend (before the release), so the hands carry the drink from
    // the mouth into the toss along the IK's arc; only the drink's tilt
    // unwinds in the grip blend below. (Blending whole arm poses instead,
    // through the toss, either jumped or turned a forearm 6.4 degrees a frame.)
    const sipLift = currentDrink && throwSip ? throwSip.lift : 0;
    const grips = currentDrink && t < Math.max(throwSpec.L.sipBlend, throwSpec.R.sipBlend, throwSpec.gripBlend + throwSpec.tiltBlend) ? gripPoses(sipLift, throwSip?.profile) : null;
    const clipTime = t;
    for (const side of ['L', 'R']) {
      const t = tailoredJacket && side === 'R' ? clipTime * (1 - .18 * (1 - smooth((clipTime - .24) / .52))) : clipTime;
      const spec = throwSpec[side], phase = spec.phases.find(x => t < x.t[1]) || spec.phases.at(-1);
      const sipWeight = sipLift > 0 ? 1 - smooth(t / spec.sipBlend) : 0;
      const local = phase.curve.getPointAt(phase.progress(t));
      let swivel = THREE.MathUtils.degToRad(keyed(throwSwivel[side], t));
      if (sipWeight > 0 && grips?.sip) {
        local.addScaledVector(grips.sip[side].wrist.clone().sub(grips.hold[side].wrist), sipWeight);
        swivel += wrap(grips.sip[side].swivel - grips.hold[side].swivel) * sipWeight;
      }
      const target = mascot.localToWorld(local);
      const open = smooth((t - spec.open[0]) / (spec.open[1] - spec.open[0]));
      writeArm(side, restArm[side]);
      nodes[`Hand${side}`].quaternion.copy(restArm[side][2]).slerp(relaxed[side].hand, open)
        .multiply(new THREE.Quaternion().setFromAxisAngle(flexAxis[side], THREE.MathUtils.degToRad(keyed(spec.flex, t))));
      solve(arms[side], target, null, swivelPole(side, target, swivel));
      orientEmpty(side, side === 'L' ? smooth((t - .533333) / (.96 - .533333)) : open);
      const blendR = throwFrom > 0 ? handRamp(0, throwSpec.raiseBlend, clipTime) : 0;
      const rRem = throwFrom > 0 ? throwFrom * (1 - blendR) : 0;
      armFree[side] = throwFrom > 0 ? rRem + blendR * open : open;
      if (shapes?.fingerDyn) {
        const isL = side === 'L';
        // Left throwing hand stays wrapped on the carton until exact detach (0.533333 s),
        // then springs cleanly open right after the drink separates — zero carton clipping.
        const fD = isL ? handRamp(.533333, .615, t) : handRamp(.08, .44, t);
        const wave = isL ? handRamp(.545, .645, t) * (1 - handRamp(.66, .96, t)) : 1 - handRamp(.44, .89, t);
        const curlTail = isL ? handRamp(.68, .96, t) : (1 - wave);
        const targetRow = [fD, .18 * curlTail, (isL ? .85 : .22) * wave, 0, 0];
        if (throwFrom > 0) {
          const fBlend = rRem + blendR * (fD - rRem), gBlend = fBlend * fBlend;
          const g0 = rRem * rRem, g1 = fD * fD;
          handRelax[side] = fBlend;
          handCurl[side] = Math.min(gBlend * Math.max(.18, targetRow[1]), g0 * .18 + blendR * (g1 * targetRow[1] - g0 * .18));
          handOpen[side] = Math.min(gBlend * targetRow[2], blendR * (g1 * targetRow[2]));
          handWrist[side] = [0, 0];
        } else {
          setHandRow(side, targetRow);
        }
      } else {
        handRelax[side] = throwFrom > 0 ? rRem + blendR * open : open;
      }
    }
    // Back throws the drink actually held, gripped closer than the carton
    // (configureGrip): start from that hold, not the carton's wider one, so
    // the hands do not jump apart on the throw's first frame; mid-sip, from
    // the sip pose itself (the drink's tilt toward the mouth unwinds a little
    // more slowly, tiltBlend per unit of lift).
    const grip = currentDrink ? 1 - smooth(t / (throwSpec.gripBlend + throwSpec.tiltBlend * sipLift)) : 0;
    if (grip > 0) {
      const hold = sipLift > 0 ? grips.sip.locals : grips.hold.locals;
      blendArm('L', hold.L, grip); blendArm('R', hold.R, grip);
    }
    // The carton idles on a head-relative hold (it follows the sip lean): the
    // throw leaves from there, not from the authored hold (a 5.5 degree pop on
    // the first frame when a selection interrupted a carton sip).
    const carton = !currentDrink && !throwFrom ? 1 - smooth(t / throwSpec.gripBlend) : 0;
    if (carton > 0) {
      const thrown = { L: readArm('L'), R: readArm('R') };
      const hold = holdLocals(nodes.HeadSquash.matrixWorld.clone().multiply(drinkFromHead));
      writeArm('L', thrown.L); writeArm('R', thrown.R);
      blendArm('L', hold.L, carton); blendArm('R', hold.R, carton);
    }
    // Started mid-raise: begin from those partly relaxed arms (exactly the
    // raise's own local-space blend) and join the throw path smoothly.
    const fromRaise = throwFrom * (1 - smooth(t / throwSpec.raiseBlend));
    if (fromRaise > 0) relaxArms(fromRaise);
    relaxArms(smooth((t - throwSpec.settle[0]) / (throwSpec.settle[1] - throwSpec.settle[0])));
    mascot.updateWorldMatrix(true, true);
  }
  // The running arm in the frog's rest frame for a swing of -1 (hand back) .. 1 (forward).
  // On the tailored jacket candidate, the forearm follows the upper arm in its swing plane
  // (elbow bend 16..38 deg, vertical forearm 4..8 deg out) so empty hands swing naturally
  // beside and behind the hips with downward forearms. On the untouched wide-bell baseline,
  // falls back to RUN_ARM so the wide jacket stays clear.
  function runGeometry(side, swing) {
    if (tailoredJacket) {
      const r = RUN_ARM_TAILORED, u = smooth((swing + 1) / 2);
      const sw = r.lean + (swing >= 0 ? swing * r.front : swing * r.back);
      const bend = THREE.MathUtils.lerp(r.bend[0], r.bend[1], u);
      const fAb = THREE.MathUtils.lerp(r.foreAbduct[0], r.foreAbduct[1], u);
      return armPlane(side, r.abduct, sw, bend, fAb);
    }
    const s = side === 'L' ? 1 : -1, ab = deg(RUN_ARM.abduct);
    const angle = deg(RUN_ARM.lean + (swing >= 0 ? swing * RUN_ARM.front : swing * RUN_ARM.back));
    const pitch = deg(THREE.MathUtils.lerp(RUN_ARM.forearm[0], RUN_ARM.forearm[1], smooth((swing + 1) / 2)));
    const upper = new THREE.Vector3(s * Math.sin(ab), -Math.cos(angle) * Math.cos(ab), Math.sin(angle) * Math.cos(ab)).normalize();
    const fore = new THREE.Vector3(s * RUN_ARM.out, Math.sin(pitch), Math.cos(pitch)).normalize();
    const elbow = runArm[side].shoulder.clone().addScaledVector(upper, arms[side].lengthA);
    const wrist = elbow.clone().addScaledVector(fore, arms[side].lengthB);
    const line = wrist.clone().sub(runArm[side].shoulder).normalize(), pole = elbow.clone().sub(runArm[side].shoulder);
    return { wrist, pole: pole.addScaledVector(line, -pole.dot(line)).normalize() };
  }
  // The running arm for this torso pose, solved from the rest arm.
  function runLocals(side, swing) {
    const saved = readArm(side), chest = nodes.Chest;
    writeArm(side, restArm[side]);
    nodes[`Hand${side}`].quaternion.copy(relaxed[side].hand);
    const g = runGeometry(side, swing);
    solve(arms[side], g.wrist.applyMatrix4(frogToChest).applyMatrix4(chest.matrixWorld), null, g.pole.applyQuaternion(frogToChestQ).applyQuaternion(wq(chest)));
    orientEmpty(side);
    const result = readArm(side);
    writeArm(side, saved);
    return result;
  }
  // Empty hands while running: relaxed at a standstill, bending into the
  // pumping run pose as the body gathers speed (moving 0..1).
  function runArms(swing, moving) {
    for (const side of ['L', 'R']) {
      writeArm(side, relaxedLocals(side));
      if (moving > 0) blendArm(side, runLocals(side, side === 'R' ? swing : -swing), moving);
    }
    mascot.updateWorldMatrix(true, true);
  }
  // Pitch the upper body forward (+) about the frog's own lateral axis,
  // shared between the spine and chest so the back bends as one curve.
  function leanForward(angle) {
    if (Math.abs(angle) < 1e-6) return;
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(wq(mascot));
    for (const [name, share] of [['Spine', .6], ['Chest', .4]]) {
      const node = nodes[name];
      worldQuaternion(node, new THREE.Quaternion().setFromAxisAngle(axis, angle * share).multiply(wq(node)));
    }
    mascot.updateWorldMatrix(true, true);
  }
  // Bend the upper body sideways about the frog's facing (+ = toward its left,
  // lengthening the right side), shared by the spine and chest.
  function bendSideways(angle) {
    if (Math.abs(angle) < 1e-6) return;
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(wq(mascot));
    for (const [name, share] of [['Spine', .6], ['Chest', .4]]) {
      const node = nodes[name];
      worldQuaternion(node, new THREE.Quaternion().setFromAxisAngle(axis, -angle * share).multiply(wq(node)));
    }
    mascot.updateWorldMatrix(true, true);
  }
  // Turn an arm back by `angle` about the frog's facing at its shoulder: the
  // idle arm keeps hanging plumb while the chest leans (following the chest
  // swung it into the jacket's bell: 184 new skinned pairs, 5.8 cm deep).
  function hangArm(side, angle) {
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(wq(mascot)), node = nodes[`UpperArm${side}`];
    worldQuaternion(node, new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(wq(node)));
    mascot.updateWorldMatrix(true, true);
  }
  // Current elbow bend direction, used as the pole for small corrections so a
  // correction can never flip the elbow to the authored hold side.
  function bendOf(chain) {
    const a = wp(chain.upper), direction = wp(chain.end).sub(a).normalize(), bend = wp(chain.lower).sub(a);
    return bend.addScaledVector(direction, -bend.dot(direction)).normalize();
  }
  function reset() { for (const [bone, value] of rest) restore(bone, value); }
  function sample(name, time, weight = 1) {
    const clip = clips.get(name); if (!clip) return;
    const clampedTime = THREE.MathUtils.clamp(time, 0, clip.duration);
    for (const { node, property, sample } of clip.tracks) {
      const values = sample.evaluate(clampedTime);
      if (property === 'quaternion') {
        node.quaternion.slerp(sampledQuaternion.fromArray(values), weight);
      } else if (property === 'position' || property === 'scale') node[property].lerp(sampledPosition.fromArray(values), weight);
    }
    mascot.updateWorldMatrix(true, true);
  }
  function place(position, yaw = placement.yaw) {
    mascot.position.copy(position); mascot.quaternion.setFromAxisAngle(Y, yaw); mascot.scale.setScalar(placement.scale);
    // Sandals (the Gintama geta) stand the whole frog up by their height.
    mascot.position.y += soleLift * placement.scale;
    mascot.updateWorldMatrix(true, true);
  }
  function restFeet() {
    return ['L', 'R'].map(side => ({ side, p: wp(nodes[`Foot${side}`]), q: wq(nodes[`Foot${side}`]) }));
  }
  function plant(feet, bendMargin = .04) {
    let drop = 0;
    for (const foot of feet) {
      const c = legs[foot.side], hip = wp(c.upper), radius = (c.lengthA + c.lengthB - bendMargin) * placement.scale;
      const horizontal = (hip.x - foot.p.x) ** 2 + (hip.z - foot.p.z) ** 2;
      const reachableY = foot.p.y + Math.sqrt(Math.max(0, radius * radius - horizontal));
      drop = Math.max(drop, hip.y - reachableY);
    }
    if (drop > 0) {
      const local = new THREE.Vector3(0, -drop, 0).applyQuaternion(wq(nodes.Pelvis.parent).invert()).divideScalar(placement.scale);
      nodes.Pelvis.position.add(local); mascot.updateWorldMatrix(true, true);
    }
    // The knee follows the foot half way: when a planted foot points away
    // from the body's heading (the trailing foot of a turning start), the
    // leg turns at the hip and the ankle shares the rest, instead of a
    // 70-degree twist at the ankle or the foot spinning on the floor.
    for (const f of feet) {
      const c = legs[f.side], g = footGeometry[f.side];
      const pole = c.pole.clone().applyQuaternion(wq(c.frame).multiply(c.frameRestInverse));
      const ahead = g.toesPivot.clone().sub(g.heelPivot).applyQuaternion(f.q).setY(0), knee = pole.clone().setY(0);
      if (ahead.lengthSq() > 1e-8 && knee.lengthSq() > 1e-8) {
        const twist = Math.atan2(knee.x * ahead.z - knee.z * ahead.x, knee.x * ahead.x + knee.z * ahead.z);
        pole.applyAxisAngle(Y, -KNEE_FOLLOW * wrap(twist - g.kneeTwist));
      }
      solve(c, f.p, f.q, pole);
    }
  }
  // Keep every sole on or above the floor. Walking always has one foot down,
  // so a hovering body drops its lower foot to the floor; a run's flight
  // phase legitimately has both feet in the air.
  function floorContacts(flight = false) {
    const feet = restFeet();
    const floor = placement.floor + soleLift * placement.scale;
    const heights = feet.map(foot => Math.min(...['Heel', 'Sole', 'ToeTip'].map(name => wp(nodes[`${name}${foot.side}`]).y - floor)));
    for (let i = 0; i < feet.length; i++) if (heights[i] < 0) feet[i].p.y -= heights[i];
    if (!flight && heights.every(y => y > 0)) { const index = heights[0] < heights[1] ? 0 : 1; feet[index].p.y -= heights[index]; }
    plant(feet);
  }
  function holdMatrix(matrix, poles = null) {
    // The socket follows the left hand. Solve both wrists against the same
    // rigid drink transform, then the child drink follows without correction.
    // Solving from the rest arm keeps one twist reference for every caller.
    for (const side of ['L', 'R']) writeArm(side, restArm[side]);
    let shortfall = 0;
    for (let i = 0; i < 2; i++) {
      const m = matrix.clone().multiply(handFromDrink[i]);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s);
      shortfall = Math.max(shortfall, solve(arms[i === 0 ? 'L' : 'R'], p, q, poles?.[i === 0 ? 'L' : 'R'] || undefined));
    }
    mascot.updateWorldMatrix(true, true);
    // How far the farther wrist fell short of its grip (0 when both reach).
    return shortfall;
  }
  function authoredDrinkMatrix() { nodes.HandL.updateWorldMatrix(true, false); return nodes.HandL.matrixWorld.clone().multiply(authoredSocket); }
  function configureGrip(radius, amount = 1) {
    handFromDrink.forEach((m, i) => m.copy(originalHands[i]));
    const closure = THREE.MathUtils.clamp((.237 - radius) * 1.04, 0, .11) * amount;
    for (let i = 0; i < 2; i++) handFromDrink[i].elements[12] += (i ? 1 : -1) * closure;
    handFromDrink[0].clone().invert().decompose(nodes.HeldDrinkSocket.position, nodes.HeldDrinkSocket.quaternion, nodes.HeldDrinkSocket.scale);
  }
  function drinkPose(lift, profile) {
    if (!currentDrink || !profile) return;
    const grip = currentDrink.userData.grip;
    if (!grip) return;
    nodes.DrinkRig.updateWorldMatrix(true, true);
    const base = authoredDrinkMatrix();
    if (lift <= 0) { holdMatrix(base); return; }
    const straw = grip.sipStyle === 'straw';
    const localTip = (straw ? grip.strawTip : grip.rim).clone().applyMatrix4(currentDrink.matrix);
    const mouth = nodes.HeadSquash.localToWorld(mouthLocal[straw ? 'StrawMouth' : 'MouthContact'].clone());
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); base.decompose(p, q, s);
    // Both arms reach for the same drink transform during each tilt trial.
    const orientation = new THREE.Quaternion(), pitch = new THREE.Quaternion();
    const lateral = new THREE.Vector3(1, 0, 0), tipOffset = new THREE.Vector3();
    const desired = new THREE.Vector3(), wrist = new THREE.Vector3(), shoulder = new THREE.Vector3();
    const contact = new THREE.Matrix4(), hand = new THREE.Matrix4();
    function aimAtMouth(angle) {
      orientation.copy(q).multiply(pitch.setFromAxisAngle(lateral, -angle));
      tipOffset.copy(localTip).multiply(s).applyQuaternion(orientation);
      desired.copy(mouth).sub(tipOffset);
    }
    function reachable(angle) {
      aimAtMouth(angle);
      contact.compose(desired, orientation, s);
      for (let i = 0; i < 2; i++) {
        const arm = i === 0 ? arms.L : arms.R;
        wrist.setFromMatrixPosition(hand.copy(contact).multiply(handFromDrink[i]));
        shoulder.setFromMatrixPosition(arm.upper.matrixWorld);
        const limit = (arm.lengthA + arm.lengthB - .055) * placement.scale;
        if (!(wrist.distanceTo(shoulder) < limit)) return false;
      }
      return true;
    }
    let tilt = straw ? .12 : Math.min(profile.tilt || 1.1, 1.12);
    if (!reachable(tilt)) {
      let lo = 0, hi = tilt;
      for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (reachable(mid)) lo = mid; else hi = mid; }
      tilt = lo;
    }
    aimAtMouth(tilt);
    q.slerp(orientation, lift);
    p.lerp(desired, lift);
    holdMatrix(contact.compose(p, q, s));
  }
  // The right arm's full-contact pose for the current torso, solved from the
  // rest arm and returned as locals without disturbing the current pose.
  function pressLocals(target, normal) {
    const saved = readArm('R');
    writeArm('R', restArm.R);
    mascot.updateWorldMatrix(true, true);
    const hand = nodes.HandR, marker = nodes.PressContact, oldQ = wq(hand);
    // Use the nominal authored pad orientation as a stable reference; map
    // its actual normal from rest hand coordinates into the current hand.
    const restHandQ = new THREE.Quaternion().setFromRotationMatrix(drinkRest.clone().multiply(handFromDrink[1]));
    const padNormal = new THREE.Vector3(.66039, -.10741, .7432).applyQuaternion(restHandQ.invert()).applyQuaternion(oldQ).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(padNormal, normal.clone().negate()).multiply(oldQ);
    const offset = marker.position.clone().multiplyScalar(placement.scale).applyQuaternion(q);
    const wrist = target.clone().addScaledVector(normal, .008).sub(offset);
    // The elbow's swivel follows the key's height above the shoulder (rest
    // shoulder over the frog's own placement, not the moving torso).
    const rise = (target.y - wp(mascot).y) / placement.scale - contract.skeleton.joints['UpperArm.R'].head[1];
    const swivel = THREE.MathUtils.lerp(PRESS_ELBOW.low, PRESS_ELBOW.high, THREE.MathUtils.smoothstep(rise, PRESS_ELBOW.from, PRESS_ELBOW.to));
    solve(arms.R, wrist, q, swivelPole('R', wrist, swivel));
    keepPalmOutside(target, normal);
    const result = readArm('R');
    writeArm('R', saved);
    return result;
  }
  // Keep every rigid finger/palm vertex on the outside of the physical key.
  // This also handles authored contact markers slightly inside a mesh. The
  // millimetre push keeps the forearm's roll: re-sharing the hand's leftover
  // twist each time it switched on or off turned the forearm by up to 14
  // degrees in one frame once the elbow swivels low (PRESS_ELBOW).
  function keepPalmOutside(target, normal) {
    const clearance = palmClearance(target, normal);
    if (clearance < .003) solve(arms.R, wp(nodes.HandR).addScaledVector(normal, .003 - clearance), wq(nodes.HandR), bendOf(arms.R), false);
  }
  // The hand rises from the relaxed arm to the key and returns: the blend runs
  // in local rotation space, so the hand travels on a natural arc.
  function press(target, normal, amount) {
    if (amount <= 0) return;
    blendArm('R', pressLocals(target, normal), amount);
    mascot.updateWorldMatrix(true, true);
    keepPalmOutside(target, normal);
  }
  // Integrate an eased speed ramp around constant-speed travel. Distance and
  // heading use the same progress so neither accelerates sharply at a stop.
  function travelFraction(fraction, duration, maxRamp = .20) {
    const ramp = Math.min(maxRamp, duration / 3), time = fraction * duration, distance = duration - ramp;
    const integral = u => 2.5 * u ** 4 - 3 * u ** 5 + u ** 6;
    return time < ramp ? ramp * integral(time / ramp) / distance
      : time > duration - ramp ? 1 - ramp * integral((duration - time) / ramp) / distance
        : (time - ramp / 2) / distance;
  }
  // A foot pitched about one of its floor pivots: p > 0 peels the heel off the
  // print while the toe pad stays put, p < 0 lands heel first with the toes up.
  // The pivot itself never moves, so a rolling contact cannot slide.
  function rolledFoot(side, print, p, lift = 0) {
    const g = footGeometry[side], q = print.q.clone();
    if (Math.abs(p) < 1e-6) return { p: print.p.clone().setY(print.p.y + lift), q };
    const pivot = (p > 0 ? g.toesPivot : g.heelPivot).clone().multiplyScalar(placement.scale);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(g.lateral, p * g.sign));
    const position = print.p.clone().add(pivot.clone().applyQuaternion(print.q)).sub(pivot.applyQuaternion(q));
    position.y += lift;
    return { p: position, q };
  }
  // One step of the swinging foot. Its heel already peeled off during the
  // previous step's landing (double support), so the swing keeps most of the
  // step: lift from the rolled pose, clear the floor, land heel first and roll
  // flat onto the new print. The first step of a walk peels within itself.
  // toeOff carries the pitch the toes counter-rotate against to stay flat.
  const ROLL = { toeOff: THREE.MathUtils.degToRad(20), heelStrike: THREE.MathUtils.degToRad(-9), preRoll: .30, firstLift: .18, landStart: .84 };
  function steppingFoot(side, from, to, u, first, clearance) {
    const liftEnd = first ? ROLL.firstLift : 0, peak = first ? ROLL.toeOff * .6 : ROLL.toeOff;
    // Only a walk's first step peels within itself (liftEnd > 0). Later steps
    // start already rolled; u / 0 at a step's first instant would be NaN.
    if (liftEnd > 0 && u <= liftEnd) {
      const p = peak * smooth(u / liftEnd);
      return { ...rolledFoot(side, from, p), toeOff: p };
    }
    if (u >= ROLL.landStart) {
      const p = ROLL.heelStrike * (1 - smooth((u - ROLL.landStart) / (1 - ROLL.landStart)));
      return { ...rolledFoot(side, to, p), toeOff: 0 };
    }
    // A cubic ease keeps the swinging foot's peak speed 20% below a quintic's.
    const s = THREE.MathUtils.smoothstep((u - liftEnd) / (ROLL.landStart - liftEnd), 0, 1);
    const start = rolledFoot(side, from, peak), end = rolledFoot(side, to, ROLL.heelStrike);
    start.p.lerp(end.p, s); start.q.slerp(end.q, s);
    start.p.y += Math.sin(Math.PI * s) ** 2 * clearance;
    return { p: start.p, q: start.q, toeOff: Math.max(0, peak * (1 - s) + ROLL.heelStrike * s) };
  }
  // Toes stay flat on the floor while the heel rises; otherwise they rest.
  // The authored cycle's toe counter-rotation is for its own foot roll and must
  // not leak onto a foot the runtime keeps flat.
  function settleToes(feet) {
    for (const foot of feet) {
      const g = footGeometry[foot.side], toes = nodes[`Toes${foot.side}`];
      toes.quaternion.copy(g.toesRest);
      if (foot.toeOff > 1e-6) toes.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(g.lateral, -foot.toeOff * g.sign));
    }
    mascot.updateWorldMatrix(true, true);
  }
  // Footprints are planned once in world space. Only the swinging foot moves;
  // the other stays planted while the body travels and changes heading. This
  // needs no frame-history cache, so missed frames cannot drag an old foot lock.
  // Returns the empty-arm swing for this instant (+ = right wrist forward).
  function steeringWalk(segment, t) {
    const fraction = THREE.MathUtils.clamp(t / segment.duration, 0, 1);
    const travel = travelFraction(fraction, segment.duration), yaw = segment.yaw + segment.angle * travel;
    const cycleDuration = clips.get('WalkCycle').duration;
    const ramp = Math.min(.20, segment.duration / 3);
    const moving = smooth(t / ramp) * (1 - smooth((t - segment.duration + ramp) / ramp));
    // The authored cycle swings the right foot through its first half (phase 0
    // is the left heel strike). Offset it so the torso sway, bob and arm swing
    // belong to the foot that is actually planted.
    const phase = (fraction * segment.steps * cycleDuration / 2 + (segment.first === 'L' ? cycleDuration / 2 : 0)) % cycleDuration;
    sample('WalkCycle', phase, moving);
    place(segment.start.clone().lerp(segment.end, travel), yaw);
    const active = Math.min(segment.steps - 1, Math.floor(fraction * segment.steps));
    const u = fraction * segment.steps - active, feet = segment.feet.map(f => ({ ...f, p: f.p.clone(), q: f.q.clone(), toeOff: 0 }));
    for (let i = 0; i <= active; i++) {
      const step = segment.footsteps[i], foot = feet.find(f => f.side === step.side);
      if (i < active) { foot.p.copy(step.p); foot.q.copy(step.q); continue; }
      const pose = steppingFoot(step.side, { p: foot.p.clone(), q: foot.q.clone() }, step, u, i === 0, .07 * placement.scale);
      foot.p.copy(pose.p); foot.q.copy(pose.q); foot.toeOff = pose.toeOff;
    }
    // Double support: while this foot lands, the next stepping foot peels its
    // heel off its print so its own step can start already rolled.
    const next = segment.footsteps[active + 1];
    if (next && u > 1 - ROLL.preRoll) {
      const foot = feet.find(f => f.side === next.side), p = ROLL.toeOff * smooth((u - 1 + ROLL.preRoll) / ROLL.preRoll);
      const pose = rolledFoot(next.side, { p: foot.p.clone(), q: foot.q.clone() }, p);
      foot.p.copy(pose.p); foot.q.copy(pose.q); foot.toeOff = p;
    }
    // Leave a little knee bend through travel, then recover the exact resting
    // stance as the body stops. Fully straight knees amplify small hip motion.
    plant(feet, .04 + .025 * moving);
    settleToes(feet);
    // Arms swing opposite the legs: at the left heel strike (phase 0) the left
    // foot is forward, so the right wrist is forward.
    return ARM_SWING * moving * Math.cos(2 * Math.PI * phase / cycleDuration);
  }
  // A running foot in the air (s = 0..1 from liftoff to touchdown), scaled by
  // the step's speed share (gentler first and braking steps). It leaves its
  // print already rolled onto the toes; the heel rises first and quickly to
  // its plateau behind the knee (the sole turns up by RUN.kick), the knee then
  // drives the foot forward and down to an almost flat landing. Travel starts
  // after a short delay and ends just before touchdown, so no part of a foot
  // moves along the floor. Only the first step from a standstill peels
  // within itself.
  // carried: the foot's orientation riding with the body at this instant
  // (body heading x rest foot). Mid-swing the foot follows the body, so the
  // knee plane and the foot stay aligned while the body turns; the ends are
  // exactly the lift and landing orientations (a slerp de Casteljau curve).
  function runSwing(side, from, to, s, first, effort = 1, carried = null) {
    const liftEnd = first ? ROLL.firstLift : 0, peak = first ? RUN.toeOff * .6 : RUN.toeOff;
    if (liftEnd > 0 && s <= liftEnd) {
      const p = peak * smooth(s / liftEnd);
      return { ...rolledFoot(side, from, p), toeOff: p };
    }
    const u = (s - liftEnd) / (1 - liftEnd), e = THREE.MathUtils.smoothstep((u - RUN.travelDelay) / (1 - RUN.travelDelay - RUN.settleDelay), 0, 1);
    const height = u < RUN.peakAt ? THREE.MathUtils.smoothstep(u / RUN.peakAt, 0, 1) : 1 - THREE.MathUtils.smoothstep((u - RUN.peakAt) / (1 - RUN.peakAt), 0, 1);
    const start = rolledFoot(side, from, peak), end = rolledFoot(side, to, RUN.heelStrike);
    start.p.lerp(end.p, e);
    if (carried) {
      const a = start.q.clone().slerp(carried, e), b = carried.clone().slerp(end.q, e);
      start.q.copy(a.slerp(b, e));
    } else start.q.slerp(end.q, e);
    const kick = RUN.kick * effort * Math.sin(Math.PI * THREE.MathUtils.clamp(u / .85, 0, 1)) ** 2;
    if (kick > 1e-6) start.q.multiply(new THREE.Quaternion().setFromAxisAngle(footGeometry[side].lateral, kick * footGeometry[side].sign));
    start.p.y += height * R.clearance * THREE.MathUtils.lerp(.45, 1, effort) * placement.scale;
    return { p: start.p, q: start.q, toeOff: Math.max(0, peak * (1 - e) + RUN.heelStrike * e) };
  }
  // Both feet at run time t (seconds). Each step lifts its foot at step.lift
  // and puts it down on its print at step.land; between its own steps a foot
  // is planted, rolling flat after touchdown and peeling its heel just before
  // the next liftoff. Prints never move while loaded.
  function runFeet(segment, t) {
    return segment.feet.map(start => {
      let print = { p: start.p, q: start.q }, landed = -Infinity, next = null;
      for (const step of segment.footsteps) {
        if (step.side !== start.side) continue;
        if (t < step.lift) { next = step; break; }
        if (t < step.land) {
          const pose = runSwing(start.side, print, step, (t - step.lift) / (step.land - step.lift), step.index === 0, step.effort);
          return { side: start.side, ...pose };
        }
        print = step; landed = step.land;
      }
      let pitch = 0;
      if (t - landed < R.roll) pitch = R.heelStrike * (1 - smooth((t - landed) / R.roll));
      else if (next && next.index > 0) {
        const peelSpan = tailoredJacket ? Math.min(R.preRoll, Math.max(.02, next.lift - landed - R.roll)) : RUN.preRoll;
        if (t > next.lift - peelSpan) pitch = R.toeOff * smooth((t - next.lift + peelSpan) / peelSpan);
      }
      return { side: start.side, ...rolledFoot(start.side, print, pitch), toeOff: Math.max(0, pitch) };
    });
  }
  // Root progress and speed share of a run at time t (seconds): an eased
  // acceleration over rampIn, constant speed and braking over rampOut, all
  // within segment.travelTime (speed share `peak` of RUN.speed); the body
  // then stands while the trailing foot closes the stance. Position is the
  // exact integral of the speed, so feet planned from it never slide.
  function runTravel(segment, t) {
    const { travelTime: T, rampIn: a, rampOut: b, peak = 1 } = segment;
    const integral = u => 2.5 * u ** 4 - 3 * u ** 5 + u ** 6, total = T - a / 2 - b / 2;
    const position = time => {
      const x = THREE.MathUtils.clamp(time, 0, T);
      return x < a ? a * integral(x / a) : x > T - b ? total - b * integral((T - x) / b) : x - a / 2;
    };
    const speedAt = time => time <= 0 || time >= T ? 0 : peak * smooth(Math.min(1, time / a)) * smooth(Math.min(1, (T - time) / b));
    return { travel: position(t) / total, moving: speedAt(t), accel: (speedAt(t + .01) - speedAt(Math.max(0, t - .01))) / .02 * Math.min(a, b) / 1.875, speedAt };
  }
  // Where the run is in its stride at time t: the most recent touchdown, the
  // share of the way to the next one, and the count of touchdowns so far.
  function runPhase(segment, t) {
    const lands = segment.landings;
    let k = -1;
    while (k + 1 < lands.length && lands[k + 1].time <= t) k++;
    const previous = k >= 0 ? lands[k] : { time: 0, side: segment.first === 'L' ? 'R' : 'L' };
    const next = lands[k + 1] || { time: previous.time + .25 };
    return { previous, k, phase: THREE.MathUtils.clamp((t - previous.time) / Math.max(1e-6, next.time - previous.time), 0, 1) };
  }
  // The run: root travel and heading from the plan, the authored walk's
  // torso sway (its walking bob is replaced by the run's), a crouch with a
  // bounce (lowest at mid-stance, highest in the flight), a lean into the
  // acceleration, and feet from runFeet. Returns the empty-arm swing (+ =
  // right wrist forward) and leaves the speed share in runEnvelope for the arms.
  function steeringRun(segment, t) {
    const { travel, moving, accel } = runTravel(segment, t), yaw = segment.yawAt(t);
    const { previous, k, phase } = runPhase(segment, t), cycle = clips.get('WalkCycle').duration;
    // The walk cycle's phase 0 is a left heel strike; follow the real touchdowns.
    sample('WalkCycle', ((previous.side === 'L' ? 0 : cycle / 2) + phase * cycle / 2) % cycle, RUN.sway * moving);
    nodes.Pelvis.position.copy(rest.get(nodes.Pelvis).p);
    place(segment.start.clone().lerp(segment.end, travel), yaw);
    // Lowest a little after touchdown (mid-stance), highest in the flight.
    const down = (R.crouch + R.bounce * (.5 + .5 * Math.cos(2 * Math.PI * (phase - .4)))) * moving * placement.scale;
    if (down > 0) {
      nodes.Pelvis.position.add(new THREE.Vector3(0, -down, 0).applyQuaternion(wq(nodes.Pelvis.parent).invert()).divideScalar(placement.scale));
      mascot.updateWorldMatrix(true, true);
    }
    leanForward(R.lean * moving + R.accelLean * THREE.MathUtils.clamp(accel, -1, 1));
    // Shoulders counter-rotate against the hips with the stride: the hip of
    // the leading leg comes forward, the opposite shoulder comes forward, and
    // the neck holds the head steady (+ swing = right shoulder forward).
    const stride = (previous.side === 'L' ? 1 : -1) * Math.cos(Math.PI * phase) * moving;
    if (Math.abs(stride) > 1e-5) {
      const up = new THREE.Vector3(0, 1, 0);
      const turn = (node, angle) => worldQuaternion(node, new THREE.Quaternion().setFromAxisAngle(up, angle).multiply(wq(node)));
      turn(nodes.Pelvis, -RUN.hipTwist * stride);
      turn(nodes.Chest, (RUN.hipTwist + RUN.shoulderTwist) * stride);
      turn(nodes.Neck, -RUN.shoulderTwist * stride);
      mascot.updateWorldMatrix(true, true);
    }
    const feet = runFeet(segment, t);
    plant(feet, .04 + .03 * moving);
    settleToes(feet);
    runEnvelope = moving;
    // Each touchdown swings the opposite arm forward (+ = right wrist).
    return (previous.side === 'L' ? 1 : -1) * Math.cos(Math.PI * phase) * moving * (k >= 0 || phase > 0 ? 1 : 0);
  }
  function frame(name, time) { reset(); sample(name, time); phase = name.toLowerCase(); }
  function pressStance(target, normal) {
    const facing = Math.atan2(-normal.x, -normal.z);
    // Square to the panel and one arm's reach out, but standing to the left of
    // the key: the right hand reaches out beside the head instead of behind it.
    const standoff = shortArms ? 0.96 : STANCE.standoff, lateral = shortArms ? 1.06 : STANCE.lateral;
    const stance = target.clone().addScaledVector(normal, standoff * placement.scale)
      .add(new THREE.Vector3(lateral * placement.scale, 0, 0).applyAxisAngle(Y, facing));
    stance.y = home.y;
    return { stance, facing };
  }
  // The catch, planned before the drink drops. The served drink lands in the
  // tray already turned and sized exactly as it will be held, upright on the
  // tray floor, so the visible catch has no snap: on the hand-off frame the
  // held drink (DrinkRig x fitted) equals the served drink. Only the DrinkRig
  // then blends from this grip to the carry hold during the lift.
  // served = { matrix: served drink world matrix, bottom: its lowest world y,
  // floor: world y of the tray floor under it (optional; else bottom) }.
  // outward: the cabinet normal (horizontal). yaw: the frog's pickup heading.
  function planCatch(yaw, tray, fitted, served, outward) {
    const s = placement.scale, pF = new THREE.Vector3(), qF = new THREE.Quaternion(), sF = new THREE.Vector3();
    fitted.decompose(pF, qF, sF);
    // The heading the drink faces in the carry hold at this stance: it lands
    // in the tray already facing that way, so lifting it never spins it.
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(drinkRestQ).multiply(qF));
    const upright = new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(front.x, front.z));
    const rigQ = upright.clone().multiply(qF.clone().invert()), heldScale = s * sF.x;
    const origin = tray.clone().addScaledVector(outward, -TRAY_SEAT * (served ? new THREE.Vector3().setFromMatrixScale(served.matrix).x : s));
    if (served) {
      // Stand the drink's base on the tray floor. The cabinet centres every
      // drink on one tray point, which sank taller bottles into the floor.
      const trayScale = new THREE.Vector3().setFromMatrixScale(served.matrix).x;
      const support = Number.isFinite(served.floor) ? served.floor : served.bottom;
      origin.y = support - (served.bottom - tray.y) / trayScale * heldScale;
    }
    const rigPosition = origin.clone().sub(pF.clone().multiplyScalar(s).applyQuaternion(rigQ));
    return { catchRig: new THREE.Matrix4().compose(rigPosition, rigQ, new THREE.Vector3(s, s, s)),
      servedMatrix: served ? new THREE.Matrix4().compose(origin, upright, new THREE.Vector3(heldScale, heldScale, heldScale)) : null };
  }
  // The authored pickup torso: the clip, kept mostly upright (squat, not bow).
  function pickupTorso(clip) {
    sample('Pickup', clip);
    // The authored chest and pelvis pitch drive the big head and visor into
    // the cabinet door above the tray (Blender BVH overlap of the posed skin);
    // the reach solve lowers the hips instead.
    for (const name of ['Spine', 'Chest', 'Neck']) nodes[name].quaternion.slerp(rest.get(nodes[name]).q, 1 - PICKUP_LEAN);
    nodes.Pelvis.quaternion.slerp(rest.get(nodes.Pelvis).q, 1 - PICKUP_PELVIS);
    mascot.updateWorldMatrix(true, true);
    // Reaching low, the shoulders come forward (the shoulder blades slide
    // round the chest): each clavicle turns toward the front, which moves the
    // shoulder joint about 0.2 forward without moving the head toward the
    // door. Full at the catch, released while the drink lifts.
    const reach = PICKUP_PROTRACT * smooth(clip / TRAY_APPROACH.arrive) * (1 - smooth((clip - .9) / .6));
    if (reach > 1e-6) {
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(wq(nodes.Chest));
      for (const [side, sign] of [['L', -1], ['R', 1]]) {
        const clavicle = nodes[`Clavicle${side}`];
        worldQuaternion(clavicle, new THREE.Quaternion().setFromAxisAngle(up, sign * reach).multiply(wq(clavicle)));
      }
      mascot.updateWorldMatrix(true, true);
    }
  }
  // Whether both wrists can reach a planned catch grip from a stance with the
  // authored pickup torso and at most PICKUP_DROP of extra squat.
  // The extra squat (world units) the arms need to reach wrist targets from
  // the current torso, with the hips sitting back PICKUP_SIT of it (which
  // carries the shoulders back too). Infinity when out of reach.
  function neededSquat(wrists, slack) {
    const back = new THREE.Vector3(0, 0, -PICKUP_SIT).applyQuaternion(wq(mascot)).setY(0);
    let need = 0;
    for (const [i, side] of ['L', 'R'].entries()) {
      const c = arms[side], shoulder = wp(c.upper), wrist = wrists[i], limit = (c.lengthA + c.lengthB - slack) * placement.scale;
      let d = 0;
      for (let k = 0; k < 8; k++) {
        const h = Math.hypot(wrist.x - shoulder.x - back.x * d, wrist.z - shoulder.z - back.z * d);
        if (h >= limit) { d = Infinity; break; }
        d = Math.max(0, shoulder.y - wrist.y - Math.sqrt(limit * limit - h * h));
      }
      need = Math.max(need, d);
    }
    return need;
  }
  function sitSquat(squat) {
    if (squat <= 0) return;
    const back = new THREE.Vector3(0, 0, -PICKUP_SIT * squat).applyQuaternion(wq(mascot)).setY(0);
    nodes.Pelvis.position.add(new THREE.Vector3(back.x, -squat, back.z).applyQuaternion(wq(nodes.Pelvis.parent).invert()).divideScalar(placement.scale));
    mascot.updateWorldMatrix(true, true);
  }
  function catchReachable(position, yaw, catchRig, gripRadius) {
    const savedGrip = handFromDrink.map(m => m.clone());
    reset(); place(position, yaw); pickupTorso(CATCH);
    if (Number.isFinite(gripRadius)) configureGrip(gripRadius, 1);
    // The pickup frame's reach rule (a slightly bent arm after at most
    // PICKUP_DROP of extra, sitting-back squat), with TRAY_STANCE.slack of
    // elbow bend left at the catch: a near-straight arm swings its elbow fastest.
    const wrists = [0, 1].map(i => new THREE.Vector3().setFromMatrixPosition(catchRig.clone().multiply(handFromDrink[i])));
    const needed = neededSquat(wrists, Math.max(.035, TRAY_STANCE.slack)), reachable = needed <= PICKUP_DROP * placement.scale;
    handFromDrink.forEach((m, i) => m.copy(savedGrip[i]));
    // The extra squat the catch needs from here, or -1 when out of reach.
    return reachable ? Math.max(0, needed) : -1;
  }
  // The hold's default elbow pole, in world space, for the current chest.
  const holdPole = c => c.pole.clone().applyQuaternion(wq(c.frame).multiply(c.frameRestInverse)).normalize();
  // An elbow's swivel about its shoulder-wrist axis d: angle 0 is the frog's
  // lateral side ("out"), +90 degrees is d x out for the left arm (mirrored
  // for the right: up for a forward reach, forward for a hanging arm). The
  // lateral axis is never along d for any reach the frog makes, so the frame,
  // the angle of a given pole and the pole for a given angle are continuous.
  function swivelFrame(side, target) {
    const d = target.clone().sub(wp(arms[side].upper)).normalize();
    const u = new THREE.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(wq(mascot));
    u.addScaledVector(d, -u.dot(d)).normalize();
    return { d, u, w: side === 'L' ? new THREE.Vector3().crossVectors(d, u) : new THREE.Vector3().crossVectors(u, d) };
  }
  function swivelOf(side, target, pole) {
    const { d, u, w } = swivelFrame(side, target), p = pole.clone().addScaledVector(d, -pole.dot(d));
    return Math.atan2(p.dot(w), p.dot(u));
  }
  function swivelPole(side, target, angle) {
    const { u, w } = swivelFrame(side, target);
    return u.multiplyScalar(Math.cos(angle)).addScaledVector(w, Math.sin(angle));
  }
  // The elbows at the tray point out to the frog's sides (TRAY_ELBOW.reach),
  // weight 1, turning to the carry hold's default pole by weight 0. The default pole
  // ("out and back") put the cabinet-side forearm through the door frame in
  // the diagonal stance, and pulling the elbows along the cabinet normal
  // instead (the previous fix) drove them back through the jacket.
  const trayElbowReach = shortArms ? deg(1.5) : TRAY_ELBOW.reach;
  function trayPole(side, weight, target) {
    const pole = holdPole(arms[side]);
    return weight <= 0 ? pole : swivelPole(side, target, THREE.MathUtils.lerp(swivelOf(side, target, pole), trayElbowReach, weight));
  }
  const gripTarget = (goal, i) => new THREE.Vector3().setFromMatrixPosition(goal.clone().multiply(handFromDrink[i]));
  // Empty hands on their way to the pre-grasp (a = 0..1). Each wrist goes
  // round the jacket (bellRoute) from its relaxed position to its grip on the
  // goal, and each elbow swivels from the relaxed arm's own angle to
  // TRAY_ELBOW.reach by TRAY_ELBOW.at of the way. At a = 0 this is exactly the relaxed pose and at
  // a = 1 exactly the hold solve (same rest twist reference, target,
  // orientation and pole), so neither end jumps.
  function approachArms(goal, a) {
    for (const [i, side] of ['L', 'R'].entries()) {
      writeArm(side, relaxedLocals(side));
      const hand = nodes[`Hand${side}`], w0 = wp(hand), q0 = wq(hand);
      const relaxedPole = relaxed[side].pole.clone().applyQuaternion(wq(nodes.Chest));
      const grip = goal.clone().multiply(handFromDrink[i]), wg = new THREE.Vector3(), qg = new THREE.Quaternion();
      grip.decompose(wg, qg, new THREE.Vector3());
      const target = bellRoute(w0, wg, a), relaxedSwivel = swivelOf(side, w0, relaxedPole);
      writeArm(side, restArm[side]);
      solve(arms[side], target, q0.slerp(qg, a), swivelPole(side, target, THREE.MathUtils.lerp(relaxedSwivel, trayElbowReach, smooth(Math.min(1, a / TRAY_ELBOW.at)))));
    }
    mascot.updateWorldMatrix(true, true);
  }
  // Footprints, timing and travel for one walk from route.position/yaw to end,
  // facing finalYaw on arrival. Appends a segment and advances the route.
  function addWalk(route, end, finalYaw, minimumSteps = 4) {
    const position = route.position, yaw = route.yaw;
    const direction = end.clone().sub(position), distance = direction.length();
    const travelYaw = distance > 1e-6 ? Math.atan2(direction.x, direction.z) : finalYaw;
    // Longer walks face their direction of travel; a short reposition turns
    // the short way instead of swinging around through a heading behind it.
    const viaTravel = wrap(travelYaw - yaw) + wrap(finalYaw - travelYaw), direct = wrap(finalYaw - yaw);
    const facesTravel = distance > .5 * placement.scale && Math.abs(viaTravel) <= Math.abs(direct) + Math.PI * 2 / 3;
    const angle = facesTravel ? viaTravel : direct;
    // Alternating footsteps sized by distance and turning. The turn per step
    // keeps each swinging foot's yaw rate within the joint-rate limits.
    // Final two footprints share the destination stance for a clean handoff.
    // Sideways travel takes shorter steps than walking forward: a wide
    // straddle under the hips reads as a split, not a step.
    const sideways = distance > 1e-6 ? Math.abs(Math.sin(travelYaw - (yaw + angle / 2))) : 0;
    const stride = THREE.MathUtils.lerp(P.stride, P.sideStride, sideways) * placement.scale;
    const steps = Math.max(minimumSteps, Math.ceil(Math.max(distance / stride, Math.abs(angle) / TURN_PER_STEP) - 1e-9));
    reset(); place(position, yaw); const feet = restFeet();
    const localFeet = feet.map(foot => ({ side: foot.side, p: foot.p.clone().sub(position).applyAxisAngle(Y, -yaw),
      q: new THREE.Quaternion().setFromAxisAngle(Y, -yaw).multiply(foot.q) }));
    const first = angle >= 0 ? 'L' : 'R';
    const plan = duration => Array.from({ length: steps }, (_, i) => {
      // Even strides, then a short closing step: the second-to-last swing is
      // no longer half again as long (and fast) as the others.
      const side = i % 2 ? (first === 'L' ? 'R' : 'L') : first, fraction = Math.min(1, (i + 1) / (steps - 1));
      const heading = yaw + angle * travelFraction(fraction, duration), center = position.clone().lerp(end, travelFraction(fraction, duration)), foot = localFeet.find(f => f.side === side);
      return { side, p: foot.p.clone().applyAxisAngle(Y, heading).add(center),
        q: new THREE.Quaternion().setFromAxisAngle(Y, heading).multiply(foot.q) };
    });
    // Size the step from the planned footprints themselves: while turning,
    // prints orbit the body, so a foot can travel much farther than the body.
    // No swing may exceed the foot speed or yaw rate the joints can follow.
    const swingTime = prints => prints.reduce((need, step, i) => {
      const before = prints.slice(0, i).reverse().find(other => other.side === step.side) || feet.find(f => f.side === step.side);
      const travel = Math.hypot(step.p.x - before.p.x, step.p.z - before.p.z), turn = step.q.angleTo(before.q);
      const window = ROLL.landStart - (i === 0 ? ROLL.firstLift : 0);
      return Math.max(need, Math.max(travel / (P.swingSpeed * placement.scale), turn / P.swingTurn) / window);
    }, P.stepTime);
    const walkPad = P.walkPad ?? .20;
    let duration = Math.max(steps * P.stepTime, distance / (P.speed * placement.scale) + walkPad);
    for (let pass = 0; pass < 2; pass++) duration = Math.max(steps * swingTime(plan(duration)), distance / (P.speed * placement.scale) + walkPad);
    const footsteps = plan(duration);
    route.segments.push({ type: 'walk', gait: 'walk', steering: true, start: position.clone(), end: end.clone(), yaw, angle, distance, steps, first, feet, footsteps,
      duration });
    route.position = end.clone(); route.yaw = finalYaw;
  }
  // A run from route.position/yaw to end, facing finalYaw on arrival. The body
  // turns into the line of travel over the first strides, runs straight and
  // turns to its final facing while braking, so it never runs sideways.
  // Each print lands a little ahead of the body; the last two close the stance
  // at the destination. Liftoff leads touchdown by RUN.lead of a step at full
  // speed and by nothing from (and to) a standstill: no flight while the body
  // accelerates from rest or brakes to a stop.
  function addRun(route, end, finalYaw) {
    const s = placement.scale, start = route.position.clone(), yaw0 = route.yaw;
    const direction = end.clone().sub(start), distance = direction.length();
    const travelYaw = Math.atan2(direction.x, direction.z);
    const turnIn = wrap(travelYaw - yaw0), turnOut = wrap(finalYaw - travelYaw);
    reset(); place(start, yaw0); const feet = restFeet();
    const localFeet = feet.map(foot => ({ side: foot.side, p: foot.p.clone().sub(start).applyAxisAngle(Y, -yaw0),
      q: new THREE.Quaternion().setFromAxisAngle(Y, -yaw0).multiply(foot.q) }));
    const along = p => (p.x - start.x) * direction.x / distance + (p.z - start.z) * direction.z / distance;
    const finalPrint = side => localFeet.find(x => x.side === side).p.clone().applyAxisAngle(Y, finalYaw).add(end);
    // The final stance is turned to the final facing, so one foot may end
    // beyond the destination along the path and the other short of it: the
    // farther foot brakes and the other closes the stance from behind. Run
    // prints are evenly spaced up to the braking print's own position.
    const brakeSide = along(finalPrint('L')) >= along(finalPrint('R')) ? 'L' : 'R', closeSide = brakeSide === 'L' ? 'R' : 'L';
    const brakeAlong = along(finalPrint(brakeSide)), closeAlong = along(finalPrint(closeSide));
    // The braking print is the second-to-last and must be on brakeSide; the
    // first step takes whichever foot that requires (one more print instead
    // shortened every stride and raised the swing rates).
    let count = Math.max(4, Math.ceil(brakeAlong / (R.stride * s) - R.firstStep - 1e-9) + 2);
    let first = turnIn >= 0 ? 'L' : 'R', openStep = false;
    // A turning start leads with the inside foot. When the braking parity
    // asked for the outside foot instead, that crossover landed in front of
    // the planted foot's long toes and the next swing scissored through the
    // other leg (Blender MCP BVH: up to 1,991 new leg-leg triangle pairs, 17 cm
    // deep on phones, 2026-11-18). One more print keeps the inside foot first
    // as a short open step; a longer open step pushed the outside foot's first
    // stride past the joint-rate guard.
    if (((count - 2) % 2 ? (first === 'L' ? 'R' : 'L') : first) !== brakeSide) {
      if (Math.abs(turnIn) > R.insideTurn) { count += 1; openStep = true; } else first = first === 'L' ? 'R' : 'L';
    }
    // A standing start pushes off with a short first step (R.firstStep of a
    // spacing, or R.openStep for the open step); the other prints are evenly
    // spaced up to the braking print.
    const firstStep = openStep ? R.openStep : R.firstStep, other = first === 'L' ? 'R' : 'L', spacing = brakeAlong / (count - 2 + firstStep);
    const printAlong = i => (firstStep + i) * spacing;
    // A turning start is slower than a straight one: the body accelerates
    // over rampIn while it turns toward the line of travel, and brakes over
    // rampOut while it turns to its final facing (cubic ease over each ramp).
    // A turn tied to distance instead, while the body accelerated, spun every
    // bone at ~600 deg/s; feet then had to swivel ~100 degrees in one stride.
    const rampFor = angle => R.ramp + R.turnRamp * Math.abs(angle) / (Math.PI / 2);
    const timing = scale => {
      const rampIn = rampFor(turnIn) * scale, rampOut = rampFor(turnOut) * scale, cruise = distance / (R.speed * s);
      const travelTime = Math.max(cruise * scale + (rampIn + rampOut) / 2, rampIn + rampOut);
      return { travelTime, rampIn, rampOut, peak: Math.min(1, distance / (R.speed * s * (travelTime - (rampIn + rampOut) / 2))) };
    };
    const yawAt = (time, { travelTime, rampIn, rampOut }) => {
      const ease = x => THREE.MathUtils.smoothstep(x, 0, 1);
      return yaw0 + turnIn * ease(time / rampIn) + turnOut * ease((time - travelTime + rampOut) / rampOut);
    };
    const plan = segment => {
      const { travelTime } = segment, { speedAt } = runTravel(segment, 0);
      const travelled = t => runTravel(segment, t).travel * distance;
      // The moment the body has travelled d along the path.
      const timeAt = d => {
        if (d <= 0) return 0;
        if (d >= distance) return travelTime;
        let lo = 0, hi = travelTime;
        for (let i = 0; i < 36; i++) { const mid = (lo + hi) / 2; if (travelled(mid) < d) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
      };
      // Contact span at the speed share the body has when it reaches d.
      const span = d => spacing * (1 - R.flight * speedAt(timeAt(d)));
      const prints = [], footYaw = { L: yaw0, R: yaw0 };
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? other : first, closing = i === count - 1, final = i >= count - 2;
        const at = closing ? closeAlong : printAlong(i), from = i >= 2 ? printAlong(i - 2) : 0;
        // From a standstill the trailing foot pushes off as the first foot
        // lands (its first stride is long; waiting until the body had passed
        // its starting stance left it a fifth of a second for 1.5 units).
        const lift = i === 0 ? 0 : i === 1 ? prints[0].land : timeAt(from + (1 - R.ahead) * span(from));
        let land = timeAt(at - R.ahead * span(at));
        if (closing) land = Math.max(land, travelTime);
        land = Math.max(land, lift + R.minSwing);
        // The braking and closing prints are exactly the final stance.
        const h = yawAt(land, segment), foot = localFeet.find(x => x.side === side);
        // A foot turns at most R.footTurn per stride toward the body's
        // heading (a turning start spreads the feet's turn over two strides);
        // the final stance prints face the final heading exactly.
        const facing = final ? finalYaw : footYaw[side] + THREE.MathUtils.clamp(wrap(h - footYaw[side]), -R.footTurn, R.footTurn);
        footYaw[side] = facing;
        const q = new THREE.Quaternion().setFromAxisAngle(Y, facing).multiply(foot.q);
        prints.push({ index: i, side, lift, land, yaw: facing, effort: closing ? .55 : Math.max(.35, speedAt((lift + land) / 2)),
          p: final ? finalPrint(side) : foot.p.clone().applyAxisAngle(Y, h).add(start.clone().addScaledVector(direction, at / distance)), q });
      }
      // No flight lasts longer than R.maxFlight: a trailing foot pushes off
      // no earlier than that before the other foot lands (braking prints that
      // land only as the body arrives otherwise left a floaty quarter second).
      for (let i = 1; i + 1 < prints.length; i++) {
        const next = prints[i + 1], closingNext = i + 2 === prints.length;
        if (prints[i].land - next.lift > R.maxFlight) next.lift = closingNext ? prints[i].land - R.maxFlight : Math.min(next.land - R.minSwing, prints[i].land - R.maxFlight);
      }
      // The closing step lands after the body has stopped: it may take as
      // long as its foot needs to swivel to the final facing (a short swing
      // with a large turn spun the foot past the joint-rate limit).
      const closing = prints.at(-1), before = prints.at(-3) || feet.find(x => x.side === closing.side);
      closing.land = Math.max(closing.land, closing.lift + Math.max(R.minSwing, 1.5 * closing.q.angleTo(before.q) / (R.closeTurn * (1 - R.travelDelay - R.settleDelay))));
      return prints;
    };
    // Slow the whole run (never the joints' limits) until every swing can
    // follow its print: peak swing-foot speed and yaw rate (both eased, peak
    // 1.5x the mean) within R limits.
    const swingNeed = prints => prints.reduce((need, step, i) => {
      const before = prints.slice(0, i).reverse().find(o => o.side === step.side) || feet.find(f => f.side === step.side);
      const travel = Math.hypot(step.p.x - before.p.x, step.p.z - before.p.z), turn = step.q.angleTo(before.q);
      const window = (step.land - step.lift) * (1 - R.travelDelay - R.settleDelay) * (i === 0 ? 1 - ROLL.firstLift : 1);
      return Math.max(need, 1.5 * travel / (R.swingSpeed * s * window), 1.5 * turn / (R.swingTurn * window));
    }, 0);
    let slow = 1, segment = timing(slow), footsteps = plan(segment);
    for (let pass = 0; pass < 8; pass++) {
      const need = swingNeed(footsteps);
      if (need <= 1.0005) break;
      slow *= Math.min(need, 1.15); segment = timing(slow); footsteps = plan(segment);
    }
    const duration = footsteps.at(-1).land + R.roll + .02;
    const landings = footsteps.map(x => ({ time: x.land, side: x.side })).sort((a, b) => a.time - b.time);
    const spacings = [];
    for (let i = 1; i < landings.length; i++) if (landings[i].time > landings[i - 1].time + 1e-6) spacings.push(landings[i].time - landings[i - 1].time);
    spacings.sort((a, b) => a - b);
    const handHalfPeriod = spacings.length ? spacings[Math.floor(spacings.length / 2)] : .25;
    route.segments.push({ type: 'walk', gait: 'run', start, end: end.clone(), yaw: yaw0, angle: wrap(finalYaw - yaw0), distance, steps: count, first, feet,
      ...segment, yawAt: time => yawAt(time, segment), footsteps, landings, handHalfPeriod, duration });
    route.position = end.clone(); route.yaw = finalYaw;
  }
  // Travel by the gait the distance calls for ('auto': run when it is long
  // enough to get going) or by the gait given; nothing when already there.
  function addMove(route, end, finalYaw, minimumSteps = 4, gait = 'auto') {
    const distance = end.distanceTo(route.position);
    if (distance < .02 * placement.scale && Math.abs(wrap(finalYaw - route.yaw)) < .02) return false;
    if (gait === 'run' || (gait === 'auto' && distance >= R.minDistance * placement.scale)) addRun(route, end, finalYaw);
    else addWalk(route, end, finalYaw, minimumSteps);
    return true;
  }
  function makeSequence(target, normal, tray, fittedDrink = null, gripRadius = null, served = null) {
    raise = null; elapsed = 0;
    // The trip starts wherever the frog stands now (home, or beside the tray
    // after a previous selection) and ends there, turned toward the viewer.
    const { stance, facing } = pressStance(target, normal);
    const route = { segments: [], position: station.position.clone(), yaw: station.yaw };
    // Overlapping action: the pressing hand starts to rise during the last
    // stride and the settle, so the press itself is shorter at the same arm speed.
    if (addMove(route, stance, facing)) route.segments.at(-1).pressLead = true;
    const segments = route.segments;
    const settleDur = P.settle ?? .05;
    segments.push({ type: 'settle', start: route.position.clone(), yaw: route.yaw, duration: settleDur, pressLead: true });
    const press = { type: 'press', start: route.position.clone(), yaw: route.yaw, duration: P.press };
    segments.push(press);
    let catchPlan = null, approachOut = null, pickupLead = false;
    if (fittedDrink) {
      // Three-quarter stance beside the tray, facing it on the diagonal, as
      // far out as both wrists can still reach the planned catch.
      const outward = normal.clone().setY(0).normalize();
      approachOut = outward.clone().applyAxisAngle(Y, -TRAY_STANCE.orbit);
      const trayFacing = Math.atan2(-approachOut.x, -approachOut.z);
      catchPlan = planCatch(trayFacing, tray, fittedDrink, served, outward);
      const [nearest, farthest] = shortArms ? [1.05, 1.65] : TRAY_STANCE.standoff, stanceAt = d => {
        const p = tray.clone().addScaledVector(approachOut, d * placement.scale); p.y = home.y; return p;
      };
      let standoff = nearest;
      const stepD = shortArms ? .02 : .05;
      for (let d = farthest; d > nearest + 1e-6; d -= stepD) {
        if (catchReachable(stanceAt(d), trayFacing, catchPlan.catchRig, gripRadius) >= 0) { standoff = d; break; }
      }
      catchPlan.drop = Math.max(0, catchReachable(stanceAt(standoff), trayFacing, catchPlan.catchRig, gripRadius));
      const pickupStance = stanceAt(standoff);
      if (pickupStance.distanceTo(route.position) > .15 * placement.scale || Math.abs(wrap(trayFacing - route.yaw)) > .02) {
        // A short reposition from the keys to the tray: a few walking steps.
        addMove(route, pickupStance, trayFacing, 2, 'walk');
        // Anticipation: the empty hands start toward the tray while arriving.
        segments.at(-1).pickupLead = true;
      }
      // Hands push in square to the slot (along the normal), clear of the
      // shelf's end walls, rather than across it on the body's diagonal.
      catchPlan.pushOut = outward;
    }
    pickupLead = !!segments.at(-1)?.pickupLead;
    const pickup = { type: 'pickup', start: route.position.clone(), yaw: route.yaw, duration: P.pickup };
    segments.push(pickup);
    // Presentation: drink in hand, the frog turns on the spot to face the
    // viewer and stays beside the tray. No walk back to the start.
    addMove(route, route.position.clone(), 0, 2);
    segments.push({ type: 'settle', start: route.position.clone(), yaw: route.yaw, duration: settleDur });
    let offset = 0; for (const segment of segments) { segment.offset = offset; offset += segment.duration; }
    // Clip events in seconds: the drink drops into the tray once the key has
    // been pressed, then stays there until the hands actually catch it.
    const pressRate = 1.6 / P.press, pickupRate = 1.6 / P.pickup;
    const securedClip = P.securedClip ?? SECURED;
    action = { segments, duration: offset, target: target.clone(), normal: normal.clone(), tray: tray.clone(), fittedDrink: fittedDrink?.clone(), gripRadius,
      pressRate, pickupRate, dispenseAt: press.offset + .733333 / pressRate, catchAt: pickup.offset + CATCH / pickupRate,
      securedAt: pickup.offset + securedClip / pickupRate, end: { position: route.position.clone(), yaw: route.yaw },
      catchRig: catchPlan?.catchRig || null, approachOut: catchPlan?.pushOut || approachOut, servedMatrix: catchPlan?.servedMatrix || null, catchDrop: catchPlan?.drop || 0, pickupLead, shortfall: 0 };
    reset(); place(station.position, station.yaw);
    return { duration: offset, update: vendFrame, finish: finishAction, servedMatrix: action.servedMatrix, securedAt: action.securedAt };
  }
  // Back's run home after the throw: from where the frog stands (or will
  // stand once a running selection ends) to home, facing the viewer.
  function planReturn() {
    const from = action?.end || station;
    returning = null;
    const route = { segments: [], position: from.position.clone(), yaw: from.yaw };
    if (!addMove(route, home.clone(), 0)) return 0;
    route.segments.push({ type: 'settle', start: route.position.clone(), yaw: route.yaw, duration: P.settle ?? .05 });
    let offset = 0; for (const segment of route.segments) { segment.offset = offset; offset += segment.duration; }
    returning = { segments: route.segments, duration: offset };
    return offset;
  }
  // One frame of empty-handed travel: legs, floor contact and the arms the
  // gait swings (bent and pumping for a run, relaxed for a walk).
  function travelFrame(segment, t) {
    reset(); place(segment.start, segment.yaw); phase = segment.type;
    if (segment.type !== 'walk') { plant(restFeet()); relaxArms(1); return 0; }
    const run = segment.gait === 'run', swing = run ? steeringRun(segment, t) : steeringWalk(segment, t);
    floorContacts(run);
    if (run) runArms(swing, runEnvelope); else relaxArms(1, swing);
    return swing;
  }
  // The DrinkRig goal through the pickup. Before the catch: the planned grip,
  // pulled back toward the frog and raised while the hands come in from the
  // pre-grasp. After it: the grip blends into the carry hold during the lift.
  function pickupGoal(clip, caught, lift, unpushed = false) {
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    action.catchRig.decompose(p, q, s);
    if (caught) {
      const bp = new THREE.Vector3(), bq = new THREE.Quaternion(), bs = new THREE.Vector3();
      authoredDrinkMatrix().decompose(bp, bq, bs);
      // The path arcs up early (peak a third of the way, zero at both ends)
      // so hands and drink rise over the tray lip while drawing back.
      p.lerp(bp, lift).y += TRAY_APPROACH.hump * placement.scale * 6.75 * lift * (1 - lift) ** 2;
      return new THREE.Matrix4().compose(p, q.slerp(bq, lift), s);
    }
    const push = unpushed ? 0 : smooth((clip - TRAY_APPROACH.push[0]) / (TRAY_APPROACH.push[1] - TRAY_APPROACH.push[0]));
    const away = (1 - push) * placement.scale;
    p.addScaledVector(action.approachOut, TRAY_APPROACH.out * away);
    p.y += TRAY_APPROACH.up * away;
    return new THREE.Matrix4().compose(p, q, s);
  }
  // Hand poses for a drink transform, as arm locals, from the rest arm.
  function holdLocals(matrix, poles = null) {
    const saved = { L: readArm('L'), R: readArm('R') };
    const shortfall = holdMatrix(matrix, poles);
    const result = { L: readArm('L'), R: readArm('R'), shortfall };
    writeArm('L', saved.L); writeArm('R', saved.R);
    return result;
  }
  function vendFrame(time, target, normal) {
    if (!action) return { press: 0, flight: 1, dispense: true, finished: true };
    elapsed = time;
    const segment = action.segments.find(s => time < s.offset + s.duration) || action.segments.at(-1);
    const t = THREE.MathUtils.clamp(time - segment.offset, 0, segment.duration);
    reset(); place(segment.start, segment.yaw); phase = segment.type;
    let pressure = 0, flight = 0, dispense = false, swing = 0;
    // Every frame states its own hand shapes (no history): empty hands relax, held ones grip.
    setHands(currentDrink ? 0 : 1);
    const running = segment.gait === 'run';
    if (segment.type === 'walk') swing = running ? steeringRun(segment, t) : steeringWalk(segment, t);
    else if (segment.type === 'press') {
      // The authored 1.6 s clip, retimed uniformly: reach, contact, key travel
      // and retraction keep their relative timing.
      const clip = t * action.pressRate, feet = restFeet();
      sample('Press', clip);
      // Low keys use the authored crouch, with feet pinned to their stance.
      const shoulder = wp(nodes.UpperArmR), drop = Math.min(.55 * placement.scale, Math.max(0, shoulder.y - target.y - .85 * placement.scale));
      if (drop) {
        const delta = new THREE.Vector3(0, -drop * smooth(clip / .4) * (1 - smooth((clip - 1.10) / .5)), 0);
        delta.applyQuaternion(wq(nodes.Pelvis.parent).invert()).divideScalar(placement.scale);
        nodes.Pelvis.position.add(delta); mascot.updateWorldMatrix(true, true); plant(feet);
      }
      // A key well above the shoulder: the body leans away from the reaching
      // arm (its right side lengthens) as the hand rises, carrying the head off
      // the arm, and straightens with the retraction.
      const retStart = tailoredJacket ? .93 : .98, retSpan = tailoredJacket ? .67 : .62;
      const pbFrom = shortArms ? .45 : PRESS_BEND.from, pbSpan = shortArms ? .42 : PRESS_BEND.span;
      const pbAngle = shortArms ? THREE.MathUtils.degToRad(22) : PRESS_BEND.angle;
      const high = THREE.MathUtils.clamp(((target.y - shoulder.y) / placement.scale - pbFrom) / pbSpan, 0, 1);
      const lean = high > 0 ? pbAngle * high * smooth(clip / .6) * (1 - smooth((clip - retStart) / retSpan)) : 0;
      if (lean) bendSideways(lean);
      // Only the pressing hand rises from the relaxed pose; the other stays
      // down, hanging plumb rather than turning in with the leaning chest.
      relaxArms(1);
      if (lean) hangArm('L', lean);
      // A cubic reach envelope (or integrated trapezoidal speed profile on the
      // tailored derivative to keep local forearm rate below 6.2 deg / 120 Hz):
      // the hand still arrives and leaves at rest with zero endpoint velocity.
      const ease = x => {
        if (!tailoredJacket) return THREE.MathUtils.smoothstep(x, 0, 1);
        const u = THREE.MathUtils.clamp(x, 0, 1), ramp = .16;
        if (u < ramp) return u * u / (2 * ramp * (1 - ramp));
        if (u > 1 - ramp) return 1 - (1 - u) * (1 - u) / (2 * ramp * (1 - ramp));
        return (u - ramp / 2) / (1 - ramp);
      };
      const reachAmount = THREE.MathUtils.lerp(PRESS_LEAD, 1, ease(clip / .60)) * (1 - ease((clip - retStart) / retSpan));
      // The pressing hand's fingers straighten into a flat pad as it reaches the key, and relax again after.
      setHands(1);
      if (shapes?.fingerDyn) {
        const recover = handRamp(1.22, 1.60, clip);
        setHandRow('R', [pressFree(reachAmount), .18 * recover, 0, 0, 0]);
        const lEnv = handRamp(0, .30, clip) * handRamp(0, .30, 1.60 - clip);
        setHandRow('L', mixRow(HAND_EMPTY, handBreath('L', clip * .90 / 1.60), lEnv));
        applyWristFollow('L');
        mascot.updateWorldMatrix(true, true);
      } else {
        handRelax.R = tailoredJacket ? 1 - THREE.MathUtils.smoothstep(reachAmount, .12, .88) : 1 - reachAmount;
      }
      applyShapes();
      press(target, normal, reachAmount);
      pressure = smooth((clip - .6333) / .10) * (1 - smooth((clip - .88) / .0867));
    } else if (segment.type === 'pickup') {
      const clip = t * action.pickupRate, feet = restFeet();
      // After the catch the authored torso straightens on an eased clock (it
      // is near rest velocity at the catch), so the body does not start to
      // rise while the drink is still down in the tray.
      pickupTorso(clip < CATCH || !action.fittedDrink ? clip : CATCH + (1.6 - CATCH) * smooth((clip - CATCH) / (1.6 - CATCH)));
      if (action.fittedDrink) {
        // Empty hands come to a pre-grasp in front of the tray, open, push in
        // and close on the drink still standing in the tray. After the catch
        // the hands lift the drink first and the body stands up behind them
        // (rise starts after lift), so the eased squat envelope always leads.
        const leadShare = action.pickupLead ? TRAY_APPROACH.lead : 0;
        const caught = clip >= CATCH, reach = leadShare + (1 - leadShare) * smooth(clip / TRAY_APPROACH.arrive);
        // Relaxed empty hands open flat for the pre-grasp as they reach, then grip. The free
        // arms take the drink's hold shape back while the lift carries it to the hold.
        if (shapes?.fingerDyn) {
          if (caught || currentDrink) setHands(0);
          else {
            const a = leadShare + (1 - leadShare) * handRamp(0, .42, clip);
            const free = 1 - handRamp(.45, .70, clip);
            const row = [free, .18 * (1 - a), .82 * a, 0, 0];
            setHandRow('L', row); setHandRow('R', row);
          }
        } else {
          handRelax.L = handRelax.R = caught || currentDrink ? 0 : 1 - Math.min(1, reach);
        }
        armFree.L = armFree.R = caught ? 1 - smooth((clip - CATCH) / (1.6 - CATCH)) : 1;
        const lift = smooth((clip - .80) / TRAY_APPROACH.lift), rise = smooth((clip - TRAY_APPROACH.rise) / (1.6 - TRAY_APPROACH.rise));
        if (Number.isFinite(action.gripRadius)) configureGrip(action.gripRadius, caught ? 1 : smooth((clip - TRAY_APPROACH.close[0]) / (TRAY_APPROACH.close[1] - TRAY_APPROACH.close[0])));
        const goal = pickupGoal(clip, caught, lift);
        const drop = Math.min(PICKUP_DROP * placement.scale, neededSquat([0, 1].map(i => new THREE.Vector3().setFromMatrixPosition(goal.clone().multiply(handFromDrink[i]))), .035));
        // The squat follows an eased envelope toward the depth the catch was
        // planned with (down over the approach, up over the whole lift), not
        // the arms' instantaneous need, which stood the frog up in 0.1 s. It
        // never goes shallower than the current goal needs.
        const planned = Math.min(action.catchDrop, PICKUP_DROP * placement.scale) * (caught ? 1 - rise : smooth(clip / TRAY_APPROACH.squat));
        const squat = Math.max(planned, Math.min(Math.max(0, drop), PICKUP_DROP * placement.scale) * (caught ? 1 : smooth(clip / TRAY_APPROACH.arrive)));
        sitSquat(squat);
        // Always re-plant: the straightened pelvis swings the authored legs,
        // so feet left unplanted would slide as the frog rises from the catch.
        plant(feet);
        if (caught || reach >= 1) {
          const weight = caught ? 1 - smooth((clip - TRAY_ELBOW.release[0]) / (TRAY_ELBOW.release[1] - TRAY_ELBOW.release[0])) : 1;
          trayPoles = { L: trayPole('L', weight, gripTarget(goal, 0)), R: trayPole('R', weight, gripTarget(goal, 1)) };
          const hold = holdLocals(goal, trayPoles); writeArm('L', hold.L); writeArm('R', hold.R);
          // A grip either hand cannot reach is a defect, not a pose: record it.
          action.shortfall = Math.max(action.shortfall, hold.shortfall);
        }
        else approachArms(goal, reach);
        mascot.updateWorldMatrix(true, true);
      } else {
        plant(feet); relaxArms(1);
        dispense = clip >= .18; flight = smooth((clip - .18) / .553333);
      }
    }
    if (['walk', 'pickup'].includes(segment.type)) floorContacts(running);
    if (action.fittedDrink) { dispense = time >= action.dispenseAt; flight = time >= action.catchAt ? 1 : 0; }
    // Carry the received drink rigidly in both hands through the turn.
    // Until the catch the hands are empty: arms swing at the sides.
    if (currentDrink && segment.type !== 'pickup') { holdMatrix(authoredDrinkMatrix()); setHands(0); }
    else if (!currentDrink && ['walk', 'settle'].includes(segment.type)) {
      if (running) runArms(swing, runEnvelope); else relaxArms(1, swing);
      setHands(1);
      if (shapes?.fingerDyn) {
        setHandRow('L', travelHandRow('L', segment, t));
        setHandRow('R', travelHandRow('R', segment, t));
        applyWristFollow('L');
        applyWristFollow('R');
        mascot.updateWorldMatrix(true, true);
      }
      if (segment.pickupLead && action.catchRig) {
        const weight = smooth((t - segment.duration + TRAY_APPROACH.leadTime) / TRAY_APPROACH.leadTime);
        if (weight > 0) {
          const swinging = { L: readArm('L'), R: readArm('R') };
          approachArms(pickupGoal(0, false, 0, true), TRAY_APPROACH.lead);
          const lead = { L: readArm('L'), R: readArm('R') };
          writeArm('L', swinging.L); writeArm('R', swinging.R);
          blendArm('L', lead.L, weight); blendArm('R', lead.R, weight);
          mascot.updateWorldMatrix(true, true);
          // The hands open toward the pre-grasp as they reach (the pickup continues from TRAY_APPROACH.lead).
          if (!shapes?.fingerDyn) handRelax.L = handRelax.R = 1 - weight * TRAY_APPROACH.lead;
        }
      }
      if (segment.pressLead) {
        const lead = segment.type === 'settle' ? PRESS_LEAD : PRESS_LEAD * (shapes?.fingerDyn ? handRamp(segment.duration - LEAD_TIME, segment.duration, t) : smooth((t - segment.duration + LEAD_TIME) / LEAD_TIME));
        // This frame's hand shape first: the palm clearance reads the morph influences.
        if (!shapes?.fingerDyn) handRelax.R = 1 - lead;
        applyShapes();
        press(action.target, action.normal, lead);
      }
      // Seamless throw follow-through carry when early launch starts the run right after release:
      // smoothly unwinds BOTH upper-body torso twist AND throwing arms into the run over 0.28 s.
      if (throwCarry && time < throwCarry.duration) {
        const w = 1 - smooth(time / throwCarry.duration);
        for (const [name, qSaved] of throwCarry.upper) {
          nodes[name].quaternion.slerp(qSaved, w);
        }
        blendArm('L', throwCarry.L, w);
        blendArm('R', throwCarry.R, w);
        if (shapes?.fingerDyn) {
          handOpen.L = Math.max(handOpen.L, throwCarry.openL * w);
          handOpen.R = Math.max(handOpen.R, throwCarry.openR * w);
        }
        mascot.updateWorldMatrix(true, true);
      }
    }
    // Subtle additive lip expression beats for the polished frog (0 at neutral idle/sip).
    if (tailoredJacket) {
      const eff = segment.type === 'press' ? Math.sin(Math.PI * THREE.MathUtils.clamp(t / Math.max(1e-4, segment.duration), 0, 1)) * .52 : 0;
      const smk = action.fittedDrink && time >= action.catchAt
        ? .62 * smooth((time - action.catchAt) / .24) * (1 - .25 * smooth((time - action.duration + .22) / .22))
        : 0;
      lipExpr.effort = eff; lipExpr.smirk = smk; lipExpr.smile = 0;
    } else {
      lipExpr.effort = lipExpr.smirk = lipExpr.smile = 0;
    }
    applyShapes();
    return { press: pressure, flight, dispense, finished: time >= action.duration, secured: time >= action.securedAt, phase: segment.type, running };
  }
  // A played selection leaves the frog where it ended (beside the tray). One
  // completed without playing (reduced motion, history) keeps it in place.
  function finishAction() {
    if (action && elapsed > 0) setStation(action.end.position, action.end.yaw);
    throwCarry = null;
    lipExpr.effort = lipExpr.smirk = lipExpr.smile = 0;
    action = null; phase = 'idle'; reset(); place(station.position, station.yaw);
    if (currentDrink) holdMatrix(authoredDrinkMatrix()); else relaxArms(1);
    setHands(currentDrink ? 0 : 1); applyShapes();
  }
  function setStation(position, yaw) {
    station.position.copy(position); station.yaw = wrap(yaw);
    station.away = position.distanceTo(home) > 1e-4 * placement.scale || Math.abs(station.yaw) > 1e-4;
  }
  return {
    contract, bones, arms, legs, rightVertices,
    get fastPacing() { return tailoredJacket; },
    // Footwear under the feet (Mascot units): the whole frog stands that much
    // higher and its soles stay planted on top of it.
    setSoleLift(height) { soleLift = Math.max(0, Number(height) || 0); },
    get soleLift() { return soleLift; },
    get soleLiftWorld() { return soleLift * placement.scale; },
    get discardRate() { return P.discardRate; },
    get throwLaunchAt() { return tailoredJacket ? FAST_PACE.throwLaunch : THROW_END; },
    get lipExpr() { return lipExpr; },
    get phase() { return phase; }, get action() { return action; }, get elapsed() { return elapsed; },
    // Where the frog stands, or will stand once the running selection ends:
    // a section frames the frog there instead of at home.
    get station() { const s = action?.end || station; return { x: s.position.x, z: s.position.z, yaw: s.yaw, away: !!action?.end || station.away }; },
    get returning() { return returning ? { duration: returning.duration } : null; },
    sample(name, time) { reset(); sample(name, time); },
    setHome({ x, z, scale = 1.05, floor = 0 }) {
      const next = new THREE.Vector3(x, floor - contract.ground.y * scale, z);
      const moved = next.distanceTo(home) > 1e-6 || Math.abs(scale - placement.scale) > 1e-6;
      placement.scale = scale; placement.floor = floor; home.copy(next);
      // The frog keeps its place beside the tray while the layout holds; a new
      // layout has a new cabinet and tray, so it then stands at the new home.
      if (!station.away || moved) setStation(home, 0);
      if (!action && phase !== 'discard') { reset(); place(station.position, station.yaw); setHands(0); applyShapes(); }
    },
    idle(time, lift = 0, profile = null) {
      if (action || phase === 'discard') return;
      reset(); sample('Idle', time % clips.get('Idle').duration); place(station.position, station.yaw);
      if (currentDrink) { drinkPose(lift, profile); lastSip = { lift, profile }; }
      else {
        // The carton keeps the original head-relative pose. The same dynamic
        // face lean used by the legacy sip carries its real straw continuously;
        // sampling a partial Sip clip here would introduce a second clock.
        holdMatrix(nodes.HeadSquash.matrixWorld.clone().multiply(drinkFromHead));
      }
      // After Back's throw the relaxed arms rise into the hold with the
      // returning carton instead of snapping to it.
      setHands(0);
      if (raise) {
        if (raise.start === null) raise.start = time;
        const relax = 1 - smooth((time - raise.start) / RAISE_DURATION);
        raise.relax = relax;
        if (relax > 0) { relaxArms(relax); setHands(relax); }
      }
      applyShapes();
    },
    setDrink(drink) {
      nodes.DrinkRig.updateWorldMatrix(true, true);
      const previousDrinkPose = nodes.DrinkRig.matrixWorld.clone();
      currentDrink = drink; lastSip = null; restore(nodes.HeldDrinkSocket, socketRest);
      handFromDrink.forEach((m, i) => m.copy(originalHands[i]));
      if (drink?.userData.grip) {
        const radius = drink.userData.grip.bodyRadius * drink.scale.x;
        // Close whole hands, not individual fingers or skinned vertices. The
        // socket's inverse offset keeps the same rigid drink transform.
        configureGrip(radius);
        // A drink handed over mid-pickup keeps the elbows the pickup frame just
        // solved; the default pole would flip them for that one frame.
        holdMatrix(previousDrinkPose, phase === 'pickup' ? trayPoles : null);
        handRelax.L = handRelax.R = 0; handCurl.L = handCurl.R = 0; handOpen.L = handOpen.R = 0; handWrist.L = [0, 0]; handWrist.R = [0, 0];
        if (phase !== 'pickup') armFree.L = armFree.R = 0;
        applyShapes();
      }
    },
    // The throw (THROW: the clip's torso, re-authored arms); both empty arms
    // end lowered to the sides instead of returning to the carton hold.
    // Back's discard can be followed by a run home (planReturn, run after the
    // throw); discard(time) then plays the run from THROW_END on.
    planReturn,
    discard(time) {
      // A new throw: if the arms were still rising into the returned carton,
      // remember how far (finishDiscard leaves them relaxed until idle runs).
      if (phase !== 'discard') { throwFrom = raise ? (raise.start === null ? 1 : raise.relax ?? 1) : 0; raise = null; throwSip = currentDrink ? lastSip : null; }
      action = null; discardTime = time;
      if (returning && time > THROW_END) {
        const t = time - THROW_END, segment = returning.segments.find(s => t < s.offset + s.duration) || returning.segments.at(-1);
        const st = THREE.MathUtils.clamp(t - segment.offset, 0, segment.duration);
        travelFrame(segment, st);
        phase = 'discard';
        setHands(1);
        if (shapes?.fingerDyn) {
          setHandRow('L', travelHandRow('L', segment, st));
          setHandRow('R', travelHandRow('R', segment, st));
          applyWristFollow('L'); applyWristFollow('R');
          mascot.updateWorldMatrix(true, true);
        }
        applyShapes();
        return;
      }
      // The clip's torso and legs; the arms follow the re-authored throw.
      frame('Discard', Math.min(time, THROW_END));
      place(station.position, station.yaw);
      throwArms(Math.min(time, THROW_END));
      if (tailoredJacket) {
        lipExpr.effort = .45 * smooth(time / .22) * (1 - smooth((time - .55) / .25));
        lipExpr.smirk = 0; lipExpr.smile = 0;
      }
      applyShapes();
    },
    // Ends the discard. Once its run home has started (or Back restores the
    // carton) the frog belongs at home; a selection that cut the throw short
    // keeps it beside the tray, where its next trip starts.
    finishDiscard(restoreDefault = true) {
      const earlyLaunch = !restoreDefault && tailoredJacket && !returning && discardTime > .533 && discardTime < THROW_END - .05;
      const upperNames = ['Spine', 'Chest', 'Neck', 'HeadBone', 'ClavicleL', 'ClavicleR'];
      const carry = earlyLaunch ? {
        upper: upperNames.filter(n => nodes[n]).map(n => [n, nodes[n].quaternion.clone()]),
        L: readArm('L'), R: readArm('R'), openL: handOpen.L, openR: handOpen.R, duration: .34,
      } : null;
      if (returning && (restoreDefault || discardTime > THROW_END)) setStation(home, 0);
      returning = null; discardTime = 0;
      throwCarry = carry;
      lipExpr.effort = 0;
      phase = 'idle'; currentDrink = null; lastSip = throwSip = null; restore(nodes.HeldDrinkSocket, socketRest);
      handFromDrink.forEach((m, i) => m.copy(originalHands[i])); reset(); place(station.position, station.yaw);
      if (carry) {
        for (const [n, q] of carry.upper) nodes[n].quaternion.copy(q);
        writeArm('L', carry.L); writeArm('R', carry.R);
      } else relaxArms(1);
      raise = { start: null };
      setHands(1); applyShapes();
    },
    // A selection made during Back's throw goes straight to the cabinet.
    cancelReturn() { if (returning && discardTime <= THROW_END) returning = null; return !returning; },
    // Stand at home at once (an instant reset, used without animation only).
    // (An instant reset also ends a carton raise in progress: the arms are back in the hold.)
    rehome() { returning = null; throwCarry = null; lipExpr.effort = lipExpr.smirk = lipExpr.smile = 0; setStation(home, 0); if (!action && phase !== 'discard') { raise = null; reset(); place(home, 0); setHands(0); applyShapes(); } },
    makeSequence, finishAction,
    press, solve, holdMatrix,
  };
}
