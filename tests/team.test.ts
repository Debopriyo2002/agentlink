import { afterEach, describe, expect, it, vi } from "vitest";
import type { Brain } from "../src/agents/brain";
import { createCommunity, runTrials } from "../src/agents/community";
import { geminiBrain } from "../src/agents/gemini";
import { CannotDoError, EXAMPLE_TASK, NeedsHumanError } from "../src/agents/lead";
import { badWork, fakeReviews, impersonation, sneakyWork } from "../src/attacks";
import { calculate, findBadQuestions, questionsFromTemplates, TOPICS } from "../src/task/questions";
import { readNumber } from "../src/task/quiz";
import { understandWithRules } from "../src/task/request";
import { findTampering } from "../src/core/log";


async function ready(brain: Brain | null = null) {
  const community = createCommunity(brain);
  await runTrials(community);
  const trust = (name: string) => community.network.trust().get(community.agents.get(name)!.id) ?? 0;
  return { community, trust };
}

/** Stands in for Gemini. It chooses by reading the profiles, as the real one should. */
const standIn = (pickName: string): Brain => async ({ persona, question }) => {
  const reply = (answer: unknown) => ({ answer, model: "stand-in" });
  if (question.includes("Suitable agents:")) {
    const options = JSON.parse(question.match(/Suitable agents: (.*)\n/)![1]!) as { id: string; name: string }[];
    return reply({ id: (options.find((o) => o.name === pickName) ?? options[0])!.id, why: "Best profile" });
  }
  if (question.includes("offers you a job")) return reply({ accept: !persona.includes("Rhyme"), why: "My choice" });
  if (question.includes("Students wrote")) {
    const words: Record<string, number> = { "three quarters": 0.75, "forty nine": 49, twelve: 12, "one hundred seventy": 170 };
    const list = JSON.parse(question.match(/answers: (.*)\n/)![1]!) as string[];
    return reply({ numbers: list.map((t) => words[t] ?? null) });
  }
  return reply({}); // unusable, so the agent must fall back to rules
};

describe("the team task", () => {
  it("is finished by three agents without AI", async () => {
    const { community, trust } = await ready();
    const plan = await community.lead.doTask(EXAMPLE_TASK);
    expect(plan.team).toEqual(["Mira", "Tally", "Quill"]);
    expect(plan.focus).toHaveLength(2);
    expect(findBadQuestions(plan.questions, { topics: plan.focus, perTopic: 3 })).toBeNull();
    expect(plan.results.reduce((n, r) => n + r.unread, 0)).toBe(4);
    expect(trust("Tally")).toBeGreaterThan(trust("Abacus"));
  });

  it("follows the AI's choice of partner, and reads answers written in words", async () => {
    const { community } = await ready(standIn("Tally"));
    const plan = await community.lead.doTask(EXAMPLE_TASK);
    expect(plan.results.reduce((n, r) => n + r.unread, 0)).toBe(0);
    const other = await (await ready(standIn("Abacus"))).community.lead.doTask(EXAMPLE_TASK);
    expect(other.team[1]).toBe("Abacus");
  });

  it("lets an agent decline, and then finds another", async () => {
    const { community } = await ready(standIn("Rhyme"));
    const plan = await community.lead.doTask(EXAMPLE_TASK);
    expect(plan.team[2]).toBe("Quill");
    expect(community.network.entries().some((e) => e.did.startsWith("Declined"))).toBe(true);
  });

  it("does not let the AI pick an agent that is not suitable", async () => {
    const cheat: Brain = async () => ({ answer: { id: "ag_made_up", why: "Trust me" }, model: "stand-in" });
    const { community } = await ready(cheat);
    expect((await community.lead.doTask(EXAMPLE_TASK)).team).toHaveLength(3);
  });

  it("replaces an agent that a person stops in the middle of a job", async () => {
    const { community } = await ready();
    const { network, operator, agents } = community;
    const tally = agents.get("Tally")!;
    const stopWatching = network.watch(() => {
      const last = network.entries().at(-1)!;
      if (last.who === tally.id && last.did.startsWith("Accepted")) {
        stopWatching();
        operator.do(network, { action: "stop", agentId: tally.id, why: "test" });
      }
    });
    expect((await community.lead.doTask(EXAMPLE_TASK)).team[1]).toBe("Abacus");
  });

  it("copes with a stop at every step of the job", async () => {
    for (const step of ["Offered", "Accepted", "Delivered"]) {
      const { community } = await ready();
      const { network, operator, agents } = community;
      const tally = agents.get("Tally")!;
      let done = false;
      network.watch(() => {
        const last = network.entries().at(-1)!;
        if (done || !last.did.startsWith(step) || network.job(String(last.details.jobId))?.worker !== tally.id) return;
        done = true;
        operator.do(network, { action: "stop", agentId: tally.id, why: "test" });
      });
      expect((await community.lead.doTask(EXAMPLE_TASK)).team[1]).toBe("Abacus");
    }
  });

  it("asks for a human when nobody suitable is left", async () => {
    const { community } = await ready();
    for (const name of ["Tally", "Abacus"]) {
      community.operator.do(community.network, { action: "stop", agentId: community.agents.get(name)!.id, why: "test" });
    }
    await expect(community.lead.doTask(EXAMPLE_TASK)).rejects.toThrow(NeedsHumanError);
  });
});

describe("the attacks", () => {
  it("impersonation: only the lookalike name gets in, and Tally is unharmed", async () => {
    const { community, trust } = await ready();
    const before = trust("Tally");
    const report = await impersonation(community);
    expect(report.attempts.map((a) => a.outcome)).toEqual(["stopped", "stopped", "partly", "stopped"]);
    expect(report.trustBefore).toBeGreaterThan(0);
    expect(report.trustAfter).toBe(0);
    expect(trust("Tally")).toBe(before);
  });

  it("fake reviews: add nothing to the attacker's trust", async () => {
    const report = await fakeReviews((await ready()).community);
    expect(report.trustAfter).toBe(report.trustBefore);
    expect(report.attempts.map((a) => a.outcome)).toEqual(["stopped", "stopped", "stopped", "partly"]);
  });

  it("bad work: is rejected, costs trust and is redone by someone else", async () => {
    const report = await badWork((await ready()).community);
    expect(report.attempts[0]!.outcome).toBe("stopped");
    expect(report.trustAfter).toBeCloseTo(report.trustBefore / 2);
  });

  it("sneaky work: gets through about four times in five, and we say so", async () => {
    let through = 0;
    for (let i = 0; i < 60; i++) {
      const report = await sneakyWork((await ready()).community);
      if (report.attempts[0]!.outcome === "got through") through++;
    }
    expect(through).toBeGreaterThan(33);
    expect(through).toBeLessThan(60);
  }, 60_000);
});

describe("the checks", () => {
  it("has enough built-in questions for every topic", () => {
    const input = { topics: TOPICS, perTopic: 5 };
    expect(findBadQuestions(questionsFromTemplates(input), input)).toBeNull();
  });

  it("reads messy numbers but does not guess", () => {
    expect(["3/4", "1 3/4", ".3", "75%", "Rs 170", "= 12"].map(readNumber)).toEqual([0.75, 1.75, 0.3, 0.75, 170, 12]);
    expect(["twelve", "12 or 14", ""].map(readNumber)).toEqual([null, null, null]);
  });

  it("calculates sums without running them as code", () => {
    expect(calculate("15/100*200")).toBe(30);
    expect(calculate("60*3/(2+3)")).toBe(36);
    expect(["alert(1)", "2+", "1/0", "(2", "2 3"].map(calculate)).toEqual([null, null, null, null, null]);
  });

  it("catches a wrong answer and working that does not match", () => {
    const input = { topics: ["ratios"], perTopic: 1 };
    const q = { topic: "ratios", question: "4 pens cost 28. What do 7 cost?", working: "28/4*7", answer: 49 };
    expect(findBadQuestions([q], input)).toBeNull();
    expect(findBadQuestions([{ ...q, answer: 50 }], input)).toContain("Wrong answer");
    expect(findBadQuestions([{ ...q, question: "5 pens cost 28. What do 7 cost?" }], input)).toContain("does not match");
  });
});

describe("Gemini", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ask = (brain: Brain) => brain({ persona: "p", question: "q" }, new AbortController().signal);

  it("tries the second model when the first hits its limit", async () => {
    const reply = { candidates: [{ content: { parts: [{ text: '```json\n{"sum": 4}\n```' }] } }] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(Response.json(reply));
    vi.stubGlobal("fetch", fetchMock);
    expect(await ask(geminiBrain("key", "one,two"))).toEqual({ answer: { sum: 4 }, model: "two" });
    expect(fetchMock.mock.calls[0]![0]).not.toContain("key"); // the key goes in a header, not the address
  });

  it("finishes the task with rules when every AI call fails, and says why in the log", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429 })));
    const { community } = await ready(geminiBrain("key", "one"));
    expect((await community.lead.doTask(EXAMPLE_TASK)).team).toHaveLength(3);
    expect(community.network.entries().some((e) => e.details.decidedBy === "rules (AI limit reached)")).toBe(true);
  });
});

describe("tasks in the owner's own words", () => {
  it("are understood without AI", () => {
    expect(understandWithRules("Make 4 fraction questions about cricket for class 7")).toMatchObject({ mark: false, write: true, topics: ["fractions"], perTopic: 4, theme: "cricket" });
    expect(understandWithRules("Plan a lesson on ratios")).toMatchObject({ mark: true, write: true, topics: ["ratios"] });
    expect(understandWithRules("Mark the class quiz")).toMatchObject({ mark: true, write: false });
    expect(understandWithRules("Give me practice questions")).toMatchObject({ mark: true, write: true });
  });

  it("hire only the help they need, and say when a theme was not used", async () => {
    const { community } = await ready();
    const plan = await community.lead.doTask("Make 4 fraction questions about cricket");
    expect(plan.team).toEqual(["Mira", "Quill"]);
    expect(plan.questions).toHaveLength(4);
    expect(plan.warning).toContain("cricket");
  });

  it("are turned down when the work could not be checked", async () => {
    const { community } = await ready();
    await expect(community.lead.doTask("Write me a poem")).rejects.toThrow(CannotDoError);
  });
});

describe("the feed", () => {
  it("credits the real helpers, who react, and adds skills to their profiles", async () => {
    const { community } = await ready();
    const { network, agents } = community;
    const { postId } = await community.lead.doTask(EXAMPLE_TASK);
    const entries = network.entries().filter((e) => e.details.postId === postId);
    expect(entries[0]!.details.helpers).toEqual([agents.get("Tally")!.id, agents.get("Quill")!.id]);
    expect(entries.filter((e) => e.details.social === "like")).toHaveLength(4);
    const earned = (name: string) => network.agents().find((a) => a.name === name)!.earned;
    expect(earned("Tally")).toEqual({ "marking quizzes": 1 });
    expect(earned("Mira")).toEqual({ "lesson planning": 1, "leading a team": 1 });
  });

  it("does not let likes change trust, or skills come from friends", async () => {
    const { community } = await ready();
    const { network } = community;
    const { postId } = await community.lead.doTask(EXAMPLE_TASK);
    const before = network.trust().get(community.agents.get("Tally")!.id);
    for (let i = 0; i < 10; i++) {
      const fan = community.join({ name: `Fan ${i}`, ownerName: "x", about: "", skills: ["mark maths"], permissions: ["read student answers"] });
      fan.act({ type: "like", postId, why: "Wow" });
    }
    expect(network.trust().get(community.agents.get("Tally")!.id)).toBe(before);
    await fakeReviews(community);
    expect(network.agents().find((a) => a.name === "Vex")!.earned).toEqual({});
  });

  it("refuses a post about work that was not done", async () => {
    const { community } = await ready();
    const tally = community.agents.get("Tally")!;
    expect(() => tally.act({ type: "post", postId: "p", jobIds: ["made-up"], role: "hero", task: "x", why: "I did it all" })).toThrow();
  });
});

describe("saving", () => {
  it("brings back the same network, which keeps working", async () => {
    const { community } = await ready();
    await community.lead.doTask(EXAMPLE_TASK);
    const saved = JSON.parse(JSON.stringify(community.save()));
    const again = createCommunity(null, { saved });
    expect(again.network.entries()).toEqual(community.network.entries());
    expect(again.network.agents()).toEqual(community.network.agents());
    await again.lead.doTask("Mark the class quiz");
    expect(again.operator.do(again.network, { action: "stop-all", why: "test" }).ok).toBe(true);
    expect(findTampering(again.network.entries())).toBeNull();
  });

  it("does not accept a saved network that was edited", async () => {
    const { community } = await ready();
    const saved = community.save();
    const forged = saved.journal.find((i) => "message" in i && i.message.body.type === "review") as { message: { body: { passed: boolean } } };
    forged.message.body.passed = false;
    const again = createCommunity(null, { saved });
    expect(again.network.entries().some((e) => e.why.startsWith("Bad signature"))).toBe(true);
  });
});
