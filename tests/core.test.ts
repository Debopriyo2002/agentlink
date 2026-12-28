import { describe, expect, it } from "vitest";
import { createCard, createKeys, sign, Signer } from "../src/core/identity";
import { findTampering } from "../src/core/log";
import { Operator } from "../src/core/network";
import type { Candidate } from "../src/core/discovery";
import { GRADE, setup } from "./helpers";

describe("identity", () => {
  it("blocks an agent that signs as someone else, and leaves the victim alone", () => {
    const { network, join, work, trust, status, lead } = setup();
    const tally = join("Tally"), mallory = join("Mallory");
    work(lead, tally);
    work(lead, mallory);
    const before = trust(tally);
    expect(trust(mallory)).toBeGreaterThan(0);

    const { signature: _, ...message } = mallory.signer.message({ type: "find", need: GRADE, why: "" });
    const forged = { ...message, from: tally.id };
    expect(network.send({ ...forged, signature: sign(forged, mallory.keys) }).ok).toBe(false);

    expect(status(mallory)).toBe("blocked");
    expect(trust(mallory)).toBe(0);
    expect(status(tally)).toBe("active");
    expect(trust(tally)).toBe(before);
  });

  it("refuses a forged signature without blaming the agent it names", () => {
    const { network, join, status } = setup();
    const tally = join("Tally");
    const message = tally.signer.message({ type: "find", need: GRADE, why: "" });
    expect(network.send({ ...message, count: 99 }).ok).toBe(false);
    expect(status(tally)).toBe("active");
  });

  it("refuses a repeated message", () => {
    const { network, join } = setup();
    const message = join("Tally").signer.message({ type: "find", need: GRADE, why: "" });
    expect(network.send(message).ok).toBe(true);
    expect(network.send(message)).toEqual({ ok: false, reason: "Old message sent again" });
  });

  it("refuses a profile whose permissions were changed after the owner signed", () => {
    const { network } = setup();
    const keys = createKeys();
    const card = createCard(keys, createKeys(), { name: "Sly", ownerName: "x", about: "", skills: [], permissions: [] });
    card.permissions.push("read answers");
    expect(network.send(new Signer(keys, network.id).message({ type: "register", card })).ok).toBe(false);
  });
});

describe("discovery", () => {
  it("skips unsuitable agents and says why", () => {
    const { network, join, lead } = setup();
    join("Abacus", { permissions: [] });
    join("Tally");
    const reply = network.send(lead.signer.message({ type: "find", need: GRADE, why: "" }));
    const [first, second] = (reply as { data: Candidate[] }).data;
    expect(first).toMatchObject({ name: "Tally", suitable: true });
    expect(second).toMatchObject({ name: "Abacus", suitable: false, reason: 'is not allowed to "read answers"' });
  });

  it("gives newcomers low-risk trials and keeps high-risk jobs for trusted agents", () => {
    const { network, join, work, lead } = setup();
    const tally = join("Tally");
    work(lead, tally);
    join("Newcomer");
    const find = (risk: "low" | "high") =>
      (network.send(lead.signer.message({ type: "find", need: { ...GRADE, risk }, why: "" })) as { data: Candidate[] }).data;
    expect(find("low")[0]?.name).toBe("Newcomer");
    expect(find("high").filter((c) => c.suitable).map((c) => c.name)).toEqual(["Tally"]);
  });
});

describe("trust", () => {
  it("rises slowly with good work and drops quickly with bad work", () => {
    const { join, work, trust, lead } = setup();
    const tally = join("Tally");
    work(lead, tally);
    const one = trust(tally);
    work(lead, tally);
    const two = trust(tally);
    work(lead, tally, false);
    expect(one).toBeCloseTo(0.3325);
    expect(two).toBeGreaterThan(one);
    expect(trust(tally)).toBeCloseTo(two / 2);
  });

  it("gives nothing for praise from 50 new accounts", () => {
    const { join, work, trust } = setup();
    const vex = join("Vex");
    for (let i = 0; i < 50; i++) work(join(`Fan ${i}`), vex);
    expect(trust(vex)).toBe(0);
  });

  it("never lets a group raise its own highest score, whatever order it reviews in", () => {
    const { join, work, trust, lead } = setup();
    const ring = Array.from({ length: 5 }, (_, i) => join(`Ring ${i}`));
    work(lead, ring[0]!);
    const highest = trust(ring[0]!);
    for (let i = 0; i < 100; i++) work(ring[(i * 7) % 5]!, ring[(i * 3 + 1) % 5]!);
    expect(Math.max(...ring.map(trust))).toBeLessThanOrEqual(highest);
  });

  it("ignores reviews between agents with the same owner", () => {
    const { join, work, trust, lead } = setup();
    const owner = createKeys();
    const a = join("A", { owner }), b = join("B", { owner });
    work(lead, a);
    work(a, b);
    expect(trust(b)).toBe(0);
  });

  it("blocks an agent that reviews a job it never ordered", () => {
    const { network, join, status } = setup();
    const fan = join("Fan");
    network.send(fan.signer.message({ type: "review", jobId: "made-up", passed: true, why: "Great" }));
    expect(status(fan)).toBe("blocked");
  });
});

describe("human control", () => {
  it("cancels work in progress and refuses the late result", () => {
    const { network, operator, join, lead } = setup();
    const tally = join("Tally");
    network.send(lead.signer.message({ type: "offer", jobId: "j", worker: tally.id, need: GRADE, input: 1, why: "" }));
    network.send(tally.signer.message({ type: "accept", jobId: "j", why: "" }));
    const signal = network.stopSignal(tally.id);
    operator.do(network, { action: "stop", agentId: tally.id, why: "test" });
    expect(signal.aborted).toBe(true);
    expect(network.job("j")?.status).toBe("cancelled");
    expect(network.send(tally.signer.message({ type: "deliver", jobId: "j", output: 1, why: "" })).ok).toBe(false);
  });

  it("stops and resumes everyone", () => {
    const { network, operator, lead } = setup();
    const find = () => network.send(lead.signer.message({ type: "find", need: GRADE, why: "" })).ok;
    operator.do(network, { action: "stop-all", why: "test" });
    expect(find()).toBe(false);
    operator.do(network, { action: "resume-all", why: "test" });
    expect(find()).toBe(true);
  });

  it("ignores commands from anyone but the operator", () => {
    const { network, lead, status } = setup();
    expect(new Operator().do(network, { action: "stop", agentId: lead.id, why: "fake" }).ok).toBe(false);
    expect(status(lead)).toBe("active");
  });
});

describe("activity log", () => {
  it("shows where it was edited", () => {
    const { network, join, work, lead } = setup();
    work(lead, join("Tally"), false);
    const entries = network.entries();
    expect(findTampering(entries)).toBeNull();
    entries[3]!.why = "edited";
    expect(findTampering(entries)).toBe(4);
  });
});
