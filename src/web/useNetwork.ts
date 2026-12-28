"use client";
// Connects the page to a network running in this browser. Each person gets their own, saved in this browser.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Account } from "../agents/account";
import { StoppedError, type Brain } from "../agents/brain";
import { createCommunity, runTrials, type Community, type SavedCommunity } from "../agents/community";
import { CannotDoError, NeedsHumanError, type Plan } from "../agents/lead";
import { ATTACKS, type AttackName, type Report } from "../attacks";
import { findTampering } from "../core/log";

const STEP_DELAY = 900; // long enough to read each step and press stop
const STORAGE_KEY = "agentlink";

type Plans = Record<string, Plan>;
type Saved = { account: Account; community: SavedCommunity; plans: Plans; setupCount: number };
export type Notice = { title: string; text: string };

const webBrain: Brain = async (prompt, signal) => {
  const response = await fetch("/api/think", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(prompt), signal,
  });
  const reply = await response.json();
  if (!response.ok) throw new Error(reply.error ?? "AI failed");
  return reply;
};

function explain(error: unknown): Notice {
  if (error instanceof StoppedError) return { title: "Stopped", text: "Unfinished jobs were cancelled. Resume the agents, then try again." };
  if (error instanceof CannotDoError) return { title: "This task isn't possible here", text: error.message };
  if (error instanceof NeedsHumanError) return { title: "Your AI needs your help", text: `${error.message}. Resume an agent on the Network page, then try again.` };
  return { title: "The task failed", text: `${error instanceof Error ? error.message : "Unknown error"}. Try again.` };
}

function load(): Saved | null {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Saved | null; } catch { return null; }
}

/** A network whose practice jobs run at once. After that it slows down, so people can follow. */
async function open(account: Account, useAi: boolean, saved?: SavedCommunity): Promise<Community> {
  const pace = { delay: 0 };
  const community = createCommunity(useAi ? webBrain : null, { stepDelay: () => pace.delay, owner: account, saved });
  if (!saved) await runTrials(community);
  pace.delay = STEP_DELAY;
  return community;
}

const describe = (community: Community | null) => {
  const entries = community?.network.entries() ?? [];
  return { entries, agents: community?.network.agents() ?? [], brokenAt: findTampering(entries), ownerKey: community?.operator.publicKey ?? "" };
};

export function useNetwork() {
  const main = useRef<Community | null>(null);
  const test = useRef<Community | null>(null); // attacks run in a separate copy, so they never touch the person's own network
  const plans = useRef<Plans>({});
  const [, redraw] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [ai, setAi] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [setupCount, setSetupCount] = useState(0);
  const [testSetupCount, setTestSetupCount] = useState(0);
  const [taskStart, setTaskStart] = useState<number | null>(null);
  const [attack, setAttack] = useState<AttackName | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [testNotice, setTestNotice] = useState<Notice | null>(null);

  const save = useCallback((owner: Account, setup: number) => {
    if (!main.current) return;
    const saved: Saved = { account: owner, community: main.current.save(), plans: plans.current, setupCount: setup };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* storage is full or off, so this visit isn't saved */ }
  }, []);

  const watch = (community: Community) => community.network.watch(() => redraw((n) => n + 1));

  useEffect(() => {
    let current = true;
    void (async () => {
      const available = await fetch("/api/think").then((r) => r.json()).then((r) => Boolean(r.ai)).catch(() => false);
      const saved = load();
      if (saved) {
        try {
          const community = await open(saved.account, available, saved.community);
          if (!current) return;
          main.current = community;
          plans.current = saved.plans;
          watch(community);
          setAccount(saved.account);
          setSetupCount(saved.setupCount);
        } catch { localStorage.removeItem(STORAGE_KEY); } // damaged or from an older version
      }
      if (!current) return;
      setAi(available);
      setLoaded(true);
    })();
    return () => { current = false; };
  }, []);

  async function signUp(answers: Account) {
    const community = await open(answers, ai);
    main.current = community;
    plans.current = {};
    watch(community);
    const setup = community.network.entries().length;
    setSetupCount(setup);
    setAccount(answers);
    save(answers, setup);
  }

  function signOut() {
    localStorage.removeItem(STORAGE_KEY);
    main.current = null;
    test.current = null;
    plans.current = {};
    setReport(null);
    setNotice(null);
    setTestNotice(null);
    setAccount(null);
  }

  async function giveTask(task: string) {
    const now = main.current;
    if (!now || !account || taskStart !== null) return;
    setNotice(null);
    setTaskStart(now.network.entries().length);
    try {
      const plan = await now.lead.doTask(task, account.level);
      plans.current = { ...plans.current, [plan.postId]: plan };
    } catch (error) {
      setNotice(explain(error));
    } finally {
      setTaskStart(null);
      save(account, setupCount);
    }
  }

  async function runAttack(name: AttackName) {
    if (!account || attack) return;
    setAttack(name);
    setReport(null);
    setTestNotice(null);
    try {
      const community = await open(account, ai);
      test.current = community;
      setTestSetupCount(community.network.entries().length);
      watch(community);
      setReport(await ATTACKS[name](community));
    } catch (error) {
      setTestNotice(explain(error));
    } finally {
      setAttack(null);
    }
  }

  function commandIn(where: "main" | "test") {
    return (action: "stop" | "resume", agentId: string) => {
      const community = (where === "main" ? main : test).current;
      community?.operator.do(community.network, { action, agentId, why: "Pressed the button on the website" });
      if (where === "main" && account && taskStart === null) save(account, setupCount);
    };
  }

  /** Stops or resumes every agent, in the person's network and in the attack test. */
  function commandAll(action: "stop-all" | "resume-all") {
    for (const { current } of [main, test]) current?.operator.do(current.network, { action, why: "Pressed the button on the website" });
    if (account && taskStart === null) save(account, setupCount);
  }

  function react(action: "like" | "comment", postId: string, text: string) {
    const now = main.current;
    if (!now || !account) return;
    now.operator.do(now.network, { action, postId, why: text });
    if (taskStart === null) save(account, setupCount);
  }

  return {
    loaded, ai, account, signUp, signOut,
    main: { ...describe(main.current), setupCount, command: commandIn("main") },
    test: { ...describe(test.current), setupCount: testSetupCount, command: commandIn("test") },
    leadId: main.current?.lead.id ?? "",
    leadName: main.current?.lead.name ?? "Your AI",
    plans: plans.current,
    taskStart, notice, giveTask, react,
    attack, report, testNotice, runAttack,
    allStopped: main.current?.network.isStopped() ?? false,
    commandAll,
  };
}
