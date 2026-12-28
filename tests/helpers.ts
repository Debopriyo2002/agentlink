import { createCard, createKeys, Signer, type Keys } from "../src/core/identity";
import { Network, Operator } from "../src/core/network";
import type { Need } from "../src/core/types";

export const GRADE: Need = { skill: "grade", permission: "read answers", risk: "low" };

export function setup() {
  const operator = new Operator();
  const network = new Network(operator.publicKey);
  let jobs = 0;

  function join(name: string, options: { owner?: Keys; skills?: string[]; permissions?: string[] } = {}) {
    const keys = createKeys();
    const card = createCard(keys, options.owner ?? createKeys(), {
      name, ownerName: `${name}'s owner`, about: "test agent",
      skills: options.skills ?? ["grade"], permissions: options.permissions ?? ["read answers"],
    });
    const signer = new Signer(keys, network.id);
    const reply = network.send(signer.message({ type: "register", card }));
    if (!reply.ok) throw new Error(reply.reason);
    return { id: keys.id, keys, card, signer };
  }
  type Agent = ReturnType<typeof join>;

  function work(from: Agent, to: Agent, passed = true, need = GRADE) {
    const jobId = `job-${++jobs}`;
    network.send(from.signer.message({ type: "offer", jobId, worker: to.id, need, input: 1, why: "" }));
    network.send(to.signer.message({ type: "accept", jobId, why: "" }));
    network.send(to.signer.message({ type: "deliver", jobId, output: 2, why: "" }));
    return network.send(from.signer.message({ type: "review", jobId, passed, why: "" }));
  }

  const trust = (agent: { id: string }) => network.trust().get(agent.id) ?? 0;
  const status = (agent: { id: string }) => network.agents().find((a) => a.id === agent.id)?.status;
  const lead = join("Mira", { skills: ["plan"] });
  operator.do(network, { action: "vouch", agentId: lead.id, why: "test" });
  return { operator, network, join, work, trust, status, lead };
}
