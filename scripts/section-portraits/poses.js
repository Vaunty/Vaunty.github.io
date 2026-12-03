// Directions are in the frog's own coordinate system (+Z faces the camera).
// Each arm has a shoulder-to-elbow direction and an elbow-to-wrist direction.
// The solver preserves the authored lengths of both bones.
const restingLeft = [[0.42, -0.76, 0.48], [-0.30, -0.85, 0.48]];
const restingRight = [[-0.42, -0.76, 0.48], [0.30, -0.85, 0.48]];
export const portraits = {
  timeline: { // Looking back over one shoulder and gesturing behind it.
    head: [-1, -12, 3], turn: -10, smile: .88, crook: .12, open: .14,
    left: [[.88,-.39,.20],[.56,.73,.26]], right: restingRight,
  },
  projects: { // Presenting a build with both palms apart.
    head: [-4, 5, -3], turn: 4, smile: 1.0, crook: -.1, open: .60,
    left: [[.64,-.62,.44],[.63,.20,.75]], right: [[-.51,-.62,.59],[.79,.37,.47]],
  },
  research: { // Thinking: one hand tucked under the chin.
    head: [4, -8, 6], turn: 9, smile: -.18, crook: .7, open: .02,
    left: restingLeft, right: [[-.59,-.58,.56],[.74,.54,.32]],
  },
  security: { // A firm stop, other hand guarding the chest.
    head: [4, 8, -3], turn: -12, smile: -.78, crook: .04, open: .05,
    left: [[.57,-.48,.66],[.14,.78,.60]], right: [[-.53,-.62,.57],[.85,.10,.47]],
  },
  experience: { // Greeting a teammate.
    head: [-4, -8, 6], turn: 8, smile: 1.14, crook: .23, open: .40,
    left: restingLeft, right: [[-.78,-.08,.62],[-.38,.86,.32]],
  },
  activity: { // A two-handed shrug with a crooked grin.
    head: [-3, 9, -9], turn: -5, smile: .65, crook: -.60, open: .31,
    left: [[.62,-.60,.50],[.43,.67,.61]], right: [[-.66,-.54,.53],[-.57,.60,.56]],
  },
  research_resume: { // Looking closely and indicating a detail.
    head: [6, 12, 5], turn: -7, smile: -.08, crook: -.36, open: .03,
    left: [[.44,-.77,.45],[-.23,-.74,.63]], right: [[-.57,-.65,.50],[-.64,.25,.71]],
  },
  industry: { // Hand over the heart, square shoulders.
    head: [-2, -3, -1], turn: 4, smile: .54, crook: -.13, open: .06,
    left: [[.48,-.68,.55],[-.69,-.30,.61]], right: [[-.54,-.69,.48],[.85,.09,.51]],
  },
};

// Roll the palm towards the reader for waving and stopping, and towards the
// ceiling for a shrug. An undefined side keeps the natural rest hand.
export const palms = {
  timeline:{L:[.15,.5,.85]}, projects:{L:[0,.92,.39]},
  security:{L:[0,.10,1]}, experience:{R:[-.12,.05,1]},
  activity:{L:[0,.92,.38],R:[0,.92,.38]}, research_resume:{R:[.10,.70,.70]},
};
