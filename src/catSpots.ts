import { dayStr, hashStr } from "./day";

export type PlaceKey =
  | "place.chozuya"
  | "place.sakura"
  | "place.lantern"
  | "place.path"
  | "place.toriiFoot"
  | "place.entrance";

export interface CatSpot {
  x: number;
  z: number;
  place: PlaceKey; // used for the fuzzy hint text
}

/**
 * ≥12 resting spots near existing landmarks. Positions are chosen beside
 * features (not on plaque slots, the basin long-press target, or the path
 * centre the visitor walks) so the cat never blocks an interaction. Torii-foot
 * spots sit just outside the pillars so they stay sensible as the 参道 grows.
 */
export const CAT_SPOTS: CatSpot[] = [
  { x: 3.6, z: 2.4, place: "place.chozuya" },
  { x: 6.2, z: -0.6, place: "place.chozuya" },
  { x: -6, z: -8, place: "place.sakura" },
  { x: 6.8, z: -24, place: "place.sakura" },
  { x: 7.6, z: -40, place: "place.sakura" },
  { x: 3.1, z: -14, place: "place.lantern" },
  { x: -3.1, z: -30, place: "place.lantern" },
  { x: 3.1, z: -46, place: "place.lantern" },
  { x: 1.1, z: -10, place: "place.path" },
  { x: -1.2, z: -22, place: "place.path" },
  { x: 4.0, z: -28.4, place: "place.toriiFoot" },
  { x: -4.0, z: -28.4, place: "place.toriiFoot" },
  { x: -3.2, z: 3.4, place: "place.entrance" },
  { x: 3.0, z: 4.2, place: "place.entrance" },
];

/** The spot for a given day (same for everyone; ?day= overrides for testing). */
export function todaysSpot(): CatSpot {
  const idx = hashStr(`cat:${dayStr()}`) % CAT_SPOTS.length;
  return CAT_SPOTS[idx];
}
