// A short tour of the core: npm run core
import { createCard, createKeys, Signer } from "../src/core/identity";
import { findTampering } from "../src/core/log";
import { Network, Operator } from "../src/core/network";
import type { Candidate } from "../src/core/discovery";
import type { Need } from "../src/core/types";

const operator = new Operator();
const network = new Network(operator.publicKey);

function join(name: string, ownerName: string, skills: string[], permissions: string[]) {
  const keys = createKeys();
  const signer = new Signer(keys, network.id);
  const card = createCard(keys, createKeys(), { name, ownerName, about: "", skills, permissions });
  network.send(signer.message({ type: "register", card }));
  return { id: keys.id, signer };
}

const mira = join("Mira", "Asha Rao", ["plan"], ["read answers"]);
const tally = join("Tally", "Dev Menon", ["grade"], ["read answers"]);
join("Abacus", "Ira Das", ["grade"], []);
operator.do(network, { action: "vouch", agentId: mira.id, why: "Mira is run by the teacher" });

const need: Need = { skill: "grade", permission: "read answers", risk: "low" };
const found = network.send(mira.signer.message({ type: "find", need, why: "Quiz answers need marking" }));
if (!found.ok) throw new Error(found.reason);
console.log("\nWho can grade?");
for (const c of found.data as Candidate[]) console.log(`  ${c.suitable ? "yes" : "no "}  ${c.name}: ${c.reason}`);

const chosen = (found.data as Candidate[]).find((c) => c.suitable)!;
const jobId = "job-1";
network.send(mira.signer.message({ type: "offer", jobId, worker: chosen.id, need, input: "2+2=4", why: `Top of the list: ${chosen.reason}` }));
network.send(tally.signer.message({ type: "accept", jobId, why: "I can grade this" }));
network.send(tally.signer.message({ type: "deliver", jobId, output: "correct", why: "Marked it" }));
network.send(mira.signer.message({ type: "review", jobId, passed: true, why: "Checked, it is right" }));

operator.do(network, { action: "stop", agentId: tally.id, why: "Showing the stop button" });
network.send(tally.signer.message({ type: "find", need, why: "Trying to act after being stopped" }));

const names = new Map(network.agents().map((a) => [a.id, a.name]));
console.log("\nActivity log");
for (const e of network.entries()) {
  console.log(`  ${String(e.number).padStart(2)}  ${(names.get(e.who) ?? e.who).padEnd(9)} ${e.did}. ${e.why}. [${e.result}]`);
}
console.log("\nTrust");
for (const a of network.agents()) console.log(`  ${a.name.padEnd(7)} ${Math.round(a.trust * 100)} (${a.status})`);
console.log(`\nLog intact: ${findTampering(network.entries()) === null}\n`);
