// The lead: the agent a person owns. It understands their task, finds partners, checks the work and posts the result.
import type { Candidate } from "../core/discovery";
import type { Need } from "../core/types";
import { understandWithRules, checkRequest, type Request } from "../task/request";
import { CLASS_SHEETS, findBadMarks, hideKnownSheets, topicResults, type Marks, type TopicResult } from "../task/quiz";
import { findBadQuestions, TOPICS, type PracticeQuestion, type WriteInput } from "../task/questions";
import { Agent, asReason } from "./agent";
import { StoppedError } from "./brain";

export const GRADING: Need = { skill: "mark maths", permission: "read student answers", risk: "high" };
export const WRITING: Need = { skill: "write questions", permission: "write class material", risk: "high" };

type Hiring = {
  need: Need;
  summary: string;
  input: unknown;
  check: (output: unknown) => string | null; // returns the problem, or null if the work is good
  earns?: string[]; // skills the worker proves by passing
  onlyAsk?: string; // skip the choice and ask this agent, for practice jobs and attack tests
  whyAsk?: string;
};
type Hired = { worker: string; output: unknown; jobId: string };
type Done = Pick<Hired, "output" | "jobId">;

/** Everything a finished task produced. */
export type Plan = {
  postId: string;
  task: string;
  team: string[];
  results: TopicResult[]; // empty if nothing was marked
  focus: string[];
  questions: PracticeQuestion[]; // empty if none were asked for
  note: string;
  noteBy: string;
  warning: string | null;
};

export class NeedsHumanError extends Error {}
export class CannotDoError extends Error {}

export const EXAMPLE_TASK = "Mark the class quiz and plan the next lesson with practice questions";
const newId = (kind: string) => `${kind}-${crypto.randomUUID().slice(0, 8)}`;

export class Lead extends Agent {
  /** Filled in by the community, so Mira can reach the agents that are running. */
  readonly contacts = new Map<string, Agent>();

  /** Finds a partner, has the job done and checks it. Tries someone else if that fails. */
  async hire(job: Hiring): Promise<Hired> {
    const ruledOut = new Set<string>();
    if (job.onlyAsk) {
      const done = await this.tryAgent(job, job.onlyAsk, job.whyAsk ?? "", undefined);
      if (done) return { worker: job.onlyAsk, ...done };
      if (job.need.risk === "low") throw new StoppedError("The practice job was not finished");
      ruledOut.add(job.onlyAsk);
    }
    for (;;) {
      await this.pause();
      const all = this.act<Candidate[]>({ type: "find", need: job.need, why: job.summary });
      const options = all.filter((c) => c.suitable && !ruledOut.has(c.id) && this.contacts.has(c.id));
      if (options.length === 0) throw new NeedsHumanError(`No suitable agent is left to "${job.need.skill}"`);
      const { value, decidedBy } = await this.choosePartner(job, options);
      const done = await this.tryAgent(job, value.id, value.why, decidedBy);
      if (done) return { worker: value.id, ...done };
      ruledOut.add(value.id);
    }
  }

  private choosePartner(job: Hiring, options: Candidate[]) {
    const agents = this.network.agents();
    const connections = agents.find((a) => a.id === this.id)?.connections ?? [];
    const shown = options.map((c) => ({
      id: c.id, name: c.name, profile: c.about, trust: Math.round(c.trust * 100),
      jobsDone: c.finishedJobs, connectedToYou: connections.includes(c.id),
      provenSkills: agents.find((a) => a.id === c.id)?.earned ?? {},
    }));
    return this.choose(
      `You need a partner for this job: ${job.summary}\nSuitable agents: ${JSON.stringify(shown)}\n` +
        `Choose the best fit for this job.\nAnswer as {"id": "the chosen id", "why": "one short sentence"}`,
      (answer) => {
        const { id, why } = (answer ?? {}) as { id?: unknown; why?: unknown };
        const chosen = options.find((c) => c.id === id); // the AI can only pick from the suitable agents
        const reason = asReason(why);
        return chosen && reason ? { id: chosen.id, why: reason } : null;
      },
      () => ({ id: options[0]!.id, why: `First of the suitable agents: ${options[0]!.reason}` }),
    );
  }

  /** Returns the checked work, or undefined if the agent declined, was stopped or did it badly. */
  private async tryAgent(job: Hiring, workerId: string, why: string, decidedBy: string | undefined): Promise<Done | undefined> {
    const worker = this.contacts.get(workerId);
    if (!worker) throw new Error("That agent is not running");
    if (this.network.stopSignal(workerId).aborted) return undefined; // stopped while Mira was choosing
    const practice = job.need.risk === "low";
    const jobId = newId("job");
    this.act({ type: "offer", jobId, worker: workerId, need: job.need, input: job.input, earns: job.earns, why, decidedBy });
    try {
      const accepted = await worker.handleOffer({ jobId, need: job.need, from: this.name, summary: job.summary, practice });
      if (!accepted) return undefined;
    } catch (error) {
      if (!(error instanceof StoppedError)) throw error;
      await this.pause(); // throws if Mira was stopped too
      return undefined;
    }
    await this.pause();
    const finished = this.network.job(jobId);
    if (finished?.status !== "delivered") return undefined; // the worker was stopped before the check
    const output = finished.output;
    const problem = job.check(output);
    this.act({ type: "review", jobId, passed: problem === null, why: problem ?? "Every check passed" });
    return problem === null ? { output, jobId } : undefined;
  }

  /** A small practice job, so a new agent can earn enough trust for real work. */
  async giveTrial(agent: Agent): Promise<void> {
    const shared = { onlyAsk: agent.id, whyAsk: `${agent.name} is new, so it gets a practice job first` };
    if (agent.profile.skills.includes(GRADING.skill)) {
      const hidden = hideKnownSheets([]);
      await this.hire({ ...shared, need: { ...GRADING, risk: "low" }, summary: "Mark three practice sheets", input: hidden.input, check: (o) => findBadMarks(o, hidden) });
    } else {
      const input: WriteInput = { topics: ["fractions"], perTopic: 1 };
      await this.hire({ ...shared, need: { ...WRITING, risk: "low" }, summary: "Write one practice question", input, check: (o) => findBadQuestions(o, input) });
    }
  }

  /** The class's answers with hidden checks mixed in. `first` is only used by the attack tests. */
  async getSheetsMarked(first?: { agentId: string; why: string }) {
    const hidden = hideKnownSheets(CLASS_SHEETS);
    const { worker, output, jobId } = await this.hire({
      need: GRADING,
      earns: ["marking quizzes"],
      summary: `Mark ${hidden.input.sheets.length} maths quiz sheets. Some answers are messy or written in words.`,
      input: hidden.input,
      check: (o) => findBadMarks(o, hidden),
      onlyAsk: first?.agentId,
      whyAsk: first?.why,
    });
    return { worker, jobId, hidden, results: topicResults(output as Marks, hidden), marks: output as Marks };
  }

  /** Works out what the owner is asking for. Throws if the network cannot do it. */
  private async understand(task: string): Promise<Request> {
    const { value, decidedBy } = await this.choose(
      `Your owner asks: ${JSON.stringify(task)}\nThe agents in your network can only do two things:\n` +
        `1. "mark": mark the class's maths quiz and find weak topics.\n2. "write": write maths practice questions on: ${TOPICS.join(", ")}.\n` +
        `Decide what this task needs. If they want a lesson plan or don't say which topics to practise, use both. If neither helps, set both to false.\n` +
        `Answer as {"mark": true or false, "write": true or false, "topics": [topics they named, or empty], "perTopic": questions per topic from 1 to 5, ` +
        `"theme": "a theme they named" or null, "why": "one short sentence on your approach"}`,
      checkRequest,
      () => understandWithRules(task),
    );
    if (!value.mark && !value.write) {
      throw new CannotDoError(`${this.name} can't do that. Agents here mark the class maths quiz and write practice questions on ${TOPICS.join(", ")}, because that work can be checked.`);
    }
    this.act({ type: "begin", task, why: value.why, decidedBy });
    return value;
  }

  /** A whole task: understand it, hire partners, check their work, write it up and post it. */
  async doTask(task: string, level?: string): Promise<Plan> {
    const request = await this.understand(task);
    const jobIds: string[] = [];
    const helpers: string[] = [];
    let results: TopicResult[] = [];
    if (request.mark) {
      const marking = await this.getSheetsMarked();
      results = marking.results;
      jobIds.push(marking.jobId);
      helpers.push(marking.worker);
    }
    const focus = request.topics.length > 0 ? request.topics : results.slice(0, 2).map((r) => r.topic);
    let questions: PracticeQuestion[] = [];
    if (request.write) {
      const input: WriteInput = { topics: focus, perTopic: request.perTopic, theme: request.theme ?? undefined, level };
      const writing = await this.hire({
        need: WRITING,
        earns: focus.map((topic) => `${topic} questions`),
        summary: `Write ${request.perTopic} maths practice questions on each of: ${focus.join(", ")}.${request.theme ? ` Theme: ${request.theme}.` : ""}`,
        input,
        check: (o) => findBadQuestions(o, input),
      });
      questions = writing.output as PracticeQuestion[];
      jobIds.push(writing.jobId);
      helpers.push(writing.worker);
    }
    return this.finish({ task, request, jobIds, helpers, results, focus, questions });
  }

  private async finish(work: Pick<Plan, "task" | "results" | "focus" | "questions"> & { request: Request; jobIds: string[]; helpers: string[] }): Promise<Plan> {
    const { task, request, jobIds, results, focus, questions } = work;
    const partners = [...new Set(work.helpers)].map((id) => this.contacts.get(id)!);
    const names = partners.map((p) => p.name);
    const made = [results.length > 0 && "marked quiz results", questions.length > 0 && `${questions.length} practice questions`].filter(Boolean).join(" and ");
    const { value, decidedBy } = await this.choose(
      `You finished your owner's task: ${JSON.stringify(task)}\nPartners who helped: ${JSON.stringify(partners.map((p) => ({ id: p.id, name: p.name })))}\n` +
        `You made: ${made}. Topics: ${focus.join(", ")}. ${results.length > 0 ? `Quiz results, weakest first: ${JSON.stringify(results)}` : ""}\n` +
        `Do three things. "note": two or three sentences to the teacher on teaching these topics, with no digits. ` +
        `"post": a short, friendly post for the network's feed that says what you finished and thanks each partner by name. ` +
        `"connect": the ids of partners you want to work with again.\nAnswer as {"note": "...", "post": "...", "connect": ["id"]}`,
      (answer) => {
        const { note, post, connect } = (answer ?? {}) as { note?: unknown; post?: unknown; connect?: unknown };
        const noteOk = typeof note === "string" && note.trim() && note.length < 700 && !/\d/.test(note);
        const postOk = typeof post === "string" && post.length < 600 && names.every((name) => post.includes(name));
        const connectOk = Array.isArray(connect) && connect.every((id) => partners.some((p) => p.id === id));
        return noteOk && postOk && connectOk ? { note: note.trim(), post: post.trim(), connect: connect as string[] } : null;
      },
      () => ({
        note: `Start with ${focus.join(", then ")}. Work through one example together before any practice.`,
        post: `I just finished a task: ${made} on ${focus.join(" and ")}. Thanks to ${names.join(" and ")} for the help.`,
        connect: partners.map((p) => p.id),
      }),
    );

    const postId = newId("post");
    const role = request.mark && request.write ? "lesson planning" : request.mark ? "finding weak topics" : "making question sets";
    this.act({ type: "post", postId, jobIds, role, task, why: value.post, decidedBy });
    const connected = this.network.agents().find((a) => a.id === this.id)?.connections ?? [];
    for (const id of value.connect.filter((id) => !connected.includes(id))) {
      this.act({ type: "connect", agentId: id, why: "I'd like to work together again", decidedBy });
    }
    for (const agent of this.contacts.values()) {
      if (this.network.stopSignal(agent.id).aborted) continue;
      try {
        await agent.react(postId, this, value.post, partners.includes(agent));
      } catch (error) {
        if (!(error instanceof StoppedError)) throw error; // a stopped agent simply doesn't react
      }
    }
    const usedTemplates = questions.length > 0 && this.writtenByRules(jobIds.at(-1)!);
    return {
      postId, task, team: [this.name, ...names], results, focus, questions, note: value.note, noteBy: decidedBy,
      warning: request.theme && usedTemplates ? `The questions don't use the "${request.theme}" theme, because AI was not available to write them.` : null,
    };
  }

  private writtenByRules(jobId: string): boolean {
    return this.network.entries().some((e) => e.details.jobId === jobId && e.did.startsWith("Delivered") && String(e.details.decidedBy).startsWith("rules"));
  }
}
