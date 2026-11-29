// Global runtime settings. For M1 we only care about "reduced motion",
// which follows the system setting (prefers-reduced-motion) by default.
// Later milestones add a user-facing low-quality toggle here too.

const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

// Heuristic: treat small screens as low quality so mid-range phones stay smooth.
const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 420;

export const settings = {
  reducedMotion: reducedMotionQuery.matches,
  // Low quality mode: fewer petals, no shadows, no post-processing.
  lowQuality: smallScreen,
};

reducedMotionQuery.addEventListener("change", (e) => {
  settings.reducedMotion = e.matches;
});
