// Trust: a score from 0 to 1, recalculated from the activity log every time.
//
// 1. Only a review of a real, finished job counts. There are no free-floating reviews.
// 2. A review can never lift an agent above half of its reviewer's own trust
//    (or above 0.95 when a human has vouched for the reviewer).
//    New accounts have 0 trust, so praise from any number of them is worth 0.
// 3. Agents with the same owner cannot raise or lower each other.
// 4. Trust starts from agents a human vouched for and flows outwards from them.
// 5. Trust is slow to gain and quick to lose. Proven fraud sets it to 0.
import type { TrustEvent } from "./types";

export const VOUCHED_TRUST = 1;
export const VOUCHED_CEILING = 0.95; // the most a vouched agent's reviews can give
export const PASS_ON = 0.5; // everyone else can pass on at most half of their own trust
export const GAIN = 0.35; // share of the remaining gap closed by one good job
export const LOSS = 0.5; // share lost for one bad job, when the reviewer has full trust

export type TrustScores = Map<string, number>;

export function calculateTrust(events: TrustEvent[]): TrustScores {
  const scores: TrustScores = new Map();
  const owners = new Map<string, string>();
  const vouched = new Set<string>();

  for (const event of events) {
    if (event.kind === "joined") {
      owners.set(event.agent, event.owner);
      scores.set(event.agent, 0);
    } else if (event.kind === "vouched") {
      vouched.add(event.agent);
      scores.set(event.agent, VOUCHED_TRUST);
    } else if (event.kind === "fraud") {
      vouched.delete(event.agent);
      scores.set(event.agent, 0);
    } else {
      const { reviewer, worker, passed } = event;
      if (owners.get(reviewer) === owners.get(worker)) continue; // rule 3
      if (vouched.has(worker)) continue; // only a human changes a vouched agent
      const reviewerTrust = scores.get(reviewer) ?? 0;
      const current = scores.get(worker) ?? 0;
      if (passed) {
        const ceiling = vouched.has(reviewer) ? VOUCHED_CEILING : reviewerTrust * PASS_ON;
        if (ceiling > current) scores.set(worker, current + GAIN * (ceiling - current));
      } else {
        scores.set(worker, current * (1 - LOSS * reviewerTrust));
      }
    }
  }
  return scores;
}
