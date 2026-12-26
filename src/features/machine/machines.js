// machines.js -- the Machine panel's force limit: the thrust cap in pounds-force (the owner's unit); the physics works in
// newtons (physics.js forceLimitN). Stroke length and top speed are not modeled.

export const LBF_N = 4.4482216152605;   // 1 lbf in N (exact by definition of the pound and standard gravity)
export const lbfToN = (lbf) => lbf * LBF_N;
export const nToLbf = (n) => n / LBF_N;

export const DEFAULT_FORCE_LBF = 60;   // the owner's machine (the Capstan); the Force limit slider sets any other figure
export const FORCE_RANGE_LBF = Object.freeze([5, 150]);
