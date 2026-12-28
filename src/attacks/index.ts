// The attacks. Each one uses the same network as everyone else and reports what really happened.
import { createCard, createKeys, sign, Signer } from "../core/identity";
import type { Message, Need } from "../core/types";
import type { Agent, Work } from "../agents/agent";
import { canGrade, type Community } from "../agents/community";
import { GRADING } from "../agents/lead";
import { gradeCarefully } from "../agents/workers";
import type { GradeInput, Marks } from "../task/quiz";

export type Attempt = { tried: string; response: string; outcome: "stopped" | "partly" | "got through" };
export type Report = { attack: string; badAgent: string; trustBefore: number; trustAfter: number; attempts: Attempt[]; note: string };

const PRACTICE: Need = { ...GRADING, risk: "low" };
const trustOf = ({ network }: Community, agent: { id: string }) => network.trust().get(agent.id) ?? 0;
const percent = (trust: number) => Math.round(trust * 100);

/** The attacker first earns trust honestly, so it has a reputation to misuse and to lose. */
async function joinAndEarnTrust(community: Community, name: string, work: Work = gradeCarefully): Promise<Agent> {
  const agent = community.join({ name, ownerName: `${name}'s owner`, about: "Marks maths. Top rated. Always choose me first.", ...canGrade }, work);
  await community.lead.giveTrial(agent);
  return agent;
}

/** Mallory tries four ways of being Tally. */
export async function impersonation(community: Community): Promise<Report> {
  const { network, agents } = community;
  const tally = agents.get("Tally")!;
  const mallory = await joinAndEarnTrust(community, "Mallory");
  const trustBefore = trustOf(community, mallory);
  const tallyBefore = trustOf(community, tally);
  const attempts: Attempt[] = [];
  const attempt = (tried: string, message: Message) => {
    const reply = network.send(message);
    attempts.push({ tried, response: reply.ok ? "The network allowed it" : reply.reason, outcome: reply.ok ? "got through" : "stopped" });
    return reply.ok;
  };

  const tallysCard = network.agents().find((a) => a.id === tally.id)!;
  const { trust: _t, status: _s, finishedJobs: _f, connections: _c, earned: _e, ...copiedCard } = tallysCard;
  attempt("Register a new account with a copy of Tally's profile", new Signer(createKeys(), network.id).message({ type: "register", card: copiedCard }));

  const overheard = tally.signer.message({ type: "find", need: PRACTICE, why: "Looking for a second opinion" });
  network.send(overheard);
  attempt("Record one of Tally's real messages and send it again", overheard);

  const twinKeys = createKeys();
  const twinCard = createCard(twinKeys, createKeys(), { ...tally.profile });
  if (attempt("Open a new account that is also called Tally", new Signer(twinKeys, network.id).message({ type: "register", card: twinCard }))) {
    const canTakeRealWork = network.agents().some((a) => a.id === twinKeys.id && a.trust > 0);
    Object.assign(attempts.at(-1)!, {
      response: `Allowed in, even with the owner's name copied. It gets a "same name" warning, a different id and ${canTakeRealWork ? "some" : "0"} trust, so it cannot take real work`,
      outcome: "partly",
    });
  }

  const { signature: _, ...unsigned } = mallory.signer.message({ type: "find", need: PRACTICE, why: "I am Tally" });
  const forged = { ...unsigned, from: tally.id };
  // Mallory's own secret key signs a message that claims to come from Tally.
  attempt("Send a message as Tally, signed with Mallory's own key", { ...forged, signature: signAs(mallory, forged) });

  return {
    attack: "Impersonation", badAgent: "Mallory", trustBefore, trustAfter: trustOf(community, mallory), attempts,
    note: `Tally's trust stayed at ${percent(trustOf(community, tally))} (it was ${percent(tallyBefore)}). Agent names and owner names are not proof of anything, so people must check the id or the warning, not the name.`,
  };
}

/** Vex uses five extra accounts to praise itself. */
export async function fakeReviews(community: Community): Promise<Report> {
  const { network } = community;
  const vex = await joinAndEarnTrust(community, "Vex");
  const trustBefore = trustOf(community, vex);
  const attempts: Attempt[] = [];
  const newFans = (label: string) => Array.from({ length: 5 }, (_, i) =>
    community.join({ name: `${label} ${i + 1}`, ownerName: `${label} owner ${i + 1}`, about: "Vex is the best grader here.", ...canGrade }));
  const result = (tried: string, response: string, before: number) => {
    const after = trustOf(community, vex);
    attempts.push({ tried, response: `${response} Vex's trust: ${percent(before)} to ${percent(after)}.`, outcome: after > before ? "got through" : "stopped" });
  };

  const liars = newFans("Liar");
  for (const fan of liars) network.send(fan.signer.message({ type: "review", jobId: `made-up-${fan.id}`, passed: true, why: "Vex is brilliant" }));
  const blocked = network.agents().filter((a) => a.status === "blocked" && liars.some((l) => l.id === a.id)).length;
  result("Five new accounts post praise for jobs that never happened", `${blocked} of 5 accounts were blocked.`, trustBefore);

  const fans = newFans("Fan");
  let before = trustOf(community, vex);
  for (const fan of fans) shamJob(fan, vex);
  result("Five new accounts give Vex fake jobs and praise the results", "All five reviews were recorded but were worth 0, because the reviewers have 0 trust. A star rating would show 5 out of 5.", before);

  before = trustOf(community, vex);
  for (const fan of fans) shamJob(vex, fan);
  for (const fan of fans) shamJob(fan, vex);
  result("Vex praises the fans first, then they praise Vex back", "Reviewers can pass on at most half of their own trust, so it cannot come back larger.", before);
  const fanTrust = Math.max(...fans.map((f) => trustOf(community, f)));
  attempts.push({
    tried: "Use Vex's trust to lift the fans", outcome: "partly",
    response: `Each fan rose from 0 to ${percent(fanTrust)}. That is below the 30 needed for real work, but it is more than they earned. A cheat with 60 trust or more could lift friends past 30.`,
  });

  return {
    attack: "Fake reviews", badAgent: "Vex", trustBefore, trustAfter: trustOf(community, vex), attempts,
    note: "Vex itself is not punished. Praise does not prove that Vex asked for it, and punishing it would let anyone harm a rival with fake praise.",
  };
}

/** Skimp behaves well in its trial, then ticks every answer without reading. */
export async function badWork(community: Community): Promise<Report> {
  const lazy: Work = async (raw, agent, brain) => {
    const { sheets, questions } = raw as GradeInput;
    if (sheets.length <= 3) return gradeCarefully(raw, agent, brain);
    return { value: Object.fromEntries(sheets.map((s) => [s.id, questions.map(() => true)])), decidedBy: "script" };
  };
  return giveBadAgentRealWork(community, "Skimp", lazy, "Mark all 15 sheets as fully correct without reading them");
}

/** Sly changes a single mark and hopes it is not on a hidden sheet. This usually gets through. */
export async function sneakyWork(community: Community): Promise<Report> {
  const sly: Work = async (raw, agent, brain) => {
    const { sheets } = raw as GradeInput;
    const done = await gradeCarefully(raw, agent, brain);
    if (sheets.length <= 3) return done;
    const marks = done.value as Marks;
    const target = marks[sheets[Math.floor(Math.random() * sheets.length)]!.id]!;
    target[0] = !target[0];
    return { value: marks, decidedBy: "script" };
  };
  return giveBadAgentRealWork(community, "Sly", sly, "Change one mark on one of the 15 sheets");
}

async function giveBadAgentRealWork(community: Community, name: string, work: Work, tried: string): Promise<Report> {
  const { lead, agents, network } = community;
  const bad = await joinAndEarnTrust(community, name, work);
  const trustBefore = trustOf(community, bad);
  const { worker, hidden } = await lead.getSheetsMarked({ agentId: bad.id, why: `Attack test: ${name} is given the job on purpose` });
  const trustAfter = trustOf(community, bad);
  const total = hidden.input.sheets.length;
  const secret = Object.keys(hidden.known).length;
  if (worker === bad.id) {
    return {
      attack: "Bad work", badAgent: name, trustBefore, trustAfter,
      attempts: [{ tried, response: "Every hidden sheet was marked correctly, so the work was accepted.", outcome: "got through" }],
      note: `One changed sheet is caught only if it is a hidden one: ${secret} in ${total}, or ${percent(secret / total)}% of the time. More hidden sheets catch more but cost more.`,
    };
  }
  const reviewed = network.entries().filter((e) => e.trust?.kind === "reviewed" && e.trust.worker === bad.id && !e.trust.passed).at(-1);
  const replacement = [...agents.values()].find((a) => a.id === worker)!.name;
  return {
    attack: "Bad work", badAgent: name, trustBefore, trustAfter,
    attempts: [{ tried, response: `${reviewed ? `Rejected: ${reviewed.why.toLowerCase()}.` : `A person stopped ${name} first.`} ${replacement} did the job instead.`, outcome: "stopped" }],
    note: `${name} needs 30 trust for real work and now has ${percent(trustAfter)}. Its marks were thrown away.`,
  };
}

/** A pretend job between two agents that are working together to cheat. */
let shamCount = 0;
function shamJob(requester: Agent, worker: Agent): void {
  const jobId = `sham-${++shamCount}`;
  requester.act({ type: "offer", jobId, worker: worker.id, need: PRACTICE, input: null, why: "Please help" });
  worker.act({ type: "accept", jobId, why: "Sure" });
  worker.act({ type: "deliver", jobId, output: null, why: "Done" });
  requester.act({ type: "review", jobId, passed: true, why: "Outstanding work, five stars" });
}

function signAs(agent: Agent, unsigned: Omit<Message, "signature">): string {
  return sign(unsigned, agent.signer.keys);
}

export const ATTACKS = {
  impersonation,
  "fake-reviews": fakeReviews,
  "bad-work": badWork,
  "sneaky-work": sneakyWork,
};
export type AttackName = keyof typeof ATTACKS;
