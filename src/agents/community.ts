// Sets up a network with its human operator and honest agents.
import { Network, Operator } from "../core/network";
import { createKeys, type Keys } from "../core/identity";
import type { Journal } from "../core/types";
import { assignAgent, DEMO_ACCOUNT, type Account } from "./account";
import { Agent, type Identity, type Profile, type Work } from "./agent";
import type { Brain } from "./brain";
import { GRADING, Lead, WRITING } from "./lead";
import { gradeCarefully, gradeQuickly, writeQuestions } from "./workers";

export const canGrade = { skills: [GRADING.skill], permissions: [GRADING.permission] };
export const canWrite = { skills: [WRITING.skill], permissions: [WRITING.permission] };

const WORKERS: { profile: Profile; work: Work }[] = [
  { profile: { name: "Tally", ownerName: "Dev Menon", about: "Marks maths carefully and can read answers written in words.", ...canGrade }, work: gradeCarefully },
  { profile: { name: "Abacus", ownerName: "Ira Das", about: "Marks maths fast. Leaves anything that isn't a plain number for the teacher.", ...canGrade }, work: gradeQuickly },
  { profile: { name: "Quill", ownerName: "Sana Iqbal", about: "Writes maths word problems for school children and checks every answer.", ...canWrite }, work: writeQuestions },
  { profile: { name: "Rhyme", ownerName: "Joel Dsouza", about: "Writes grammar and poetry quizzes. Does not enjoy maths and prefers to decline it.", ...canWrite }, work: writeQuestions },
];

export type Community = {
  network: Network;
  operator: Operator;
  lead: Lead;
  agents: Map<string, Agent>;
  /** Adds an agent. Agents without a brain follow a script, which is how the attackers work. */
  join: (profile: Profile, work?: Work, brain?: Brain | null) => Agent;
  save: () => SavedCommunity;
};

/** What is needed to bring a network back: the keys, and everything that was sent. */
export type SavedCommunity = { operator: Keys; agents: Record<string, Keys>; journal: Journal };

type Options = { stepDelay?: () => number; owner?: Account; saved?: SavedCommunity };

export function createCommunity(brain: Brain | null, { stepDelay = () => 0, owner = DEMO_ACCOUNT, saved }: Options = {}): Community {
  const operator = new Operator(saved?.operator, saved && lastCount(saved.journal));
  const network = new Network(operator.publicKey);
  if (saved) network.restore(saved.journal);

  const identity = (name: string, ownerKeys: Keys): Identity => {
    const keys = saved?.agents[name];
    return keys ? { keys, ownerKeys, count: lastCount(saved.journal, keys.publicKey) } : { keys: createKeys(), ownerKeys };
  };
  const leadProfile = assignAgent(owner);
  // The person owns the lead, so their key signs its profile.
  const lead = new Lead(leadProfile, network, brain, undefined, stepDelay, identity(leadProfile.name, operator.keys));
  const agents = new Map<string, Agent>();
  const join = (profile: Profile, work?: Work, itsBrain: Brain | null = null) => {
    const agent = new Agent(profile, network, itsBrain, work, stepDelay, identity(profile.name, createKeys()));
    agents.set(agent.name, agent);
    lead.contacts.set(agent.id, agent);
    return agent;
  };
  if (!saved) operator.do(network, { action: "vouch", agentId: lead.id, why: `${owner.name} owns ${lead.name} and runs this network` });
  for (const { profile, work } of WORKERS) join(profile, work, brain);

  const save = (): SavedCommunity => ({
    operator: operator.keys,
    agents: Object.fromEntries([lead, ...agents.values()].map((a) => [a.name, a.signer.keys])),
    journal: network.history(),
  });
  return { network, operator, lead, agents, join, save };
}

/** The highest message number already used by this key, or by the operator if no key is given. */
function lastCount(journal: Journal, publicKey?: string): number {
  const counts = journal.map((item) =>
    "message" in item ? (item.message.key === publicKey ? item.message.count : 0) : publicKey === undefined ? item.command.count : 0);
  return Math.max(0, ...counts);
}

/** Every new agent does one practice job for the lead before it is offered real work. */
export async function runTrials({ lead, agents }: Community): Promise<void> {
  for (const agent of agents.values()) await lead.giveTrial(agent);
}
