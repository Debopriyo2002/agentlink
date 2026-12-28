// Discovery: given what a job needs, sort every agent and say why each one is or isn't suitable.
import type { Card, Need } from "./types";

export const HIGH_RISK_MIN_TRUST = 0.3;

export type AgentStatus = "active" | "stopped" | "blocked";
export type AgentView = Card & { trust: number; status: AgentStatus; finishedJobs: number; connections: string[]; earned: Record<string, number> };
export type Candidate = {
  id: string;
  name: string;
  about: string;
  trust: number;
  finishedJobs: number;
  suitable: boolean;
  reason: string;
};

/** Returns the reason an agent cannot take a job, or null if it can. */
export function whyNot(agent: AgentView, need: Need): string | null {
  if (agent.status !== "active") return `is ${agent.status}`;
  if (!agent.skills.includes(need.skill)) return `cannot do "${need.skill}"`;
  if (!agent.permissions.includes(need.permission)) return `is not allowed to "${need.permission}"`;
  if (need.risk === "high" && agent.trust < HIGH_RISK_MIN_TRUST) return "has too little trust for a high-risk job";
  return null;
}

/**
 * Best partner first. High-risk jobs go to the most trusted agent.
 * Low-risk jobs try an unproven agent first, so newcomers have a way to earn trust.
 */
export function rankPartners(agents: AgentView[], need: Need): Candidate[] {
  const isTrial = (a: AgentView) => need.risk === "low" && a.finishedJobs === 0;
  return agents
    .map((agent) => ({ agent, problem: whyNot(agent, need) }))
    .sort(
      (a, b) =>
        Number(a.problem !== null) - Number(b.problem !== null) ||
        Number(isTrial(b.agent)) - Number(isTrial(a.agent)) ||
        b.agent.trust - a.agent.trust, // equal agents stay in the order they joined
    )
    .map(({ agent, problem }) => ({
      id: agent.id,
      name: agent.name,
      about: agent.about,
      finishedJobs: agent.finishedJobs,
      trust: agent.trust,
      suitable: problem === null,
      reason: problem ?? (isTrial(agent) ? "new agent, gets a low-risk trial" : `has trust ${Math.round(agent.trust * 100)}`),
    }));
}
