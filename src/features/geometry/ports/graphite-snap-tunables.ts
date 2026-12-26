// Ported from GraphiteEditor/Graphite@0d716bed8ed67c29d9b301db051421f216f5a6b9
// libraries/snapping/src/tunables.rs (the numbers) and solve.rs (the hold-and-unseat rule), 2.11.
// MIT License, Copyright (c) Graphite contributors: the full text is in ./LICENSES/graphite.txt.

/** The numbers that decide how snapping feels. Distances are in screen pixels. */
export interface Tunables {
  /** How close a snap must be before it can engage. */
  reach: number;
  /** How far the pointer must stray from an engaged snap before it lets go (further than `reach`, so snaps do not flicker at their edge). */
  release: number;
  /** How much nearer a rival of equal standing must be before it takes over from the engaged snap. */
  switchMargin: number;
  /** How far a position may lie from a track and still count as being on it. */
  onTrack: number;
  /** How much further away than the nearest candidate a more specific kind of snap may be and still be preferred to it. */
  tie: number;
}

export const TUNABLES: Tunables = { reach: 8, release: 12, switchMargin: 2, onTrack: 0.5, tie: 0.5 };

/** A candidate on one axis: its distance (screen px) and its tier (lower is more specific). */
export interface Rival {
  distance: number;
  tier: number;
}

/**
 * solve.rs `unseats`: a rival takes over from the held snap only when it is of a more specific tier,
 * or of the same tier and nearer by more than the switch margin.
 */
export const unseats = (rival: Rival, held: Rival, t: Tunables = TUNABLES) => rival.tier < held.tier || (rival.tier === held.tier && rival.distance + t.switchMargin < held.distance);

/** solve.rs `hold`: the engaged snap holds while it is within the release distance. */
export const holds = (held: Rival, t: Tunables = TUNABLES) => held.distance <= t.release;
