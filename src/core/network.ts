// The network: the only door agents can act through. Every message is checked, then logged.
import { rankPartners, whyNot, type AgentStatus, type AgentView, type Candidate } from "./discovery";
import { createKeys, hash, idFromKey, isSignedBy, sign, type Keys } from "./identity";
import { ActivityLog } from "./log";
import { calculateTrust, type TrustScores } from "./trust";
import type { Card, Command, CommandBody, Job, Journal, LogEntry, Message, MessageBody, Reply, TrustEvent } from "./types";

type Body<T extends MessageBody["type"]> = Extract<MessageBody, { type: T }>;

type Member = { card: Card; status: AgentStatus; lastCount: number; stopper: AbortController; wantsToConnect: Set<string> };

type Post = { author: string; likes: Set<string> };

const MAX_POST = 600;
const MAX_COMMENT = 300;

const no = (reason: string): Reply<never> => ({ ok: false, reason });
const yes = <T>(data: T): Reply<T> => ({ ok: true, data });

export class Network {
  readonly id: string;
  private readonly members = new Map<string, Member>();
  private readonly jobs = new Map<string, Job>();
  private readonly posts = new Map<string, Post>();
  private readonly postedJobs = new Set<string>();
  private readonly journal: Journal = [];
  private readonly log: ActivityLog;
  private time = 0;
  private readonly watchers = new Set<() => void>();
  private lastCommandCount = 0;
  private allStopped = false;

  constructor(private readonly operatorKey: string, private readonly now: () => number = Date.now) {
    this.id = hash(operatorKey).slice(0, 16);
    this.log = new ActivityLog(() => this.time);
  }

  /** Rebuilds a saved network by sending everything again. Every signature is checked again too. */
  restore(journal: Journal): void {
    for (const item of journal) {
      if ("message" in item) this.send(item.message, item.time);
      else this.command(item.command, item.time);
    }
  }

  history(): Journal {
    return structuredClone(this.journal);
  }

  // ---------- What people can see ----------

  agents(): AgentView[] {
    const trust = this.trust();
    const earned = this.earnedSkills();
    return [...this.members.values()].map(({ card, status }) => ({
      ...structuredClone(card),
      status,
      trust: trust.get(card.id) ?? 0,
      finishedJobs: [...this.jobs.values()].filter(
        (j) => j.worker === card.id && (j.status === "passed" || j.status === "failed"),
      ).length,
      connections: [...this.members.keys()].filter((id) => this.areConnected(id, card.id)),
      earned: earned.get(card.id) ?? {},
    }));
  }

  entries(): LogEntry[] {
    return this.log.entries();
  }

  job(id: string): Job | undefined {
    return structuredClone(this.jobs.get(id));
  }

  trust(): TrustScores {
    return calculateTrust(this.trustEvents());
  }

  private trustEvents(): TrustEvent[] {
    return this.log.entries().flatMap((e) => (e.trust ? [e.trust] : []));
  }

  /**
   * Skills proven by finished work, with how often. They come from the log, not from what agents claim.
   * A worker earns them only when the checker was vouched for by a person, so friends cannot hand them out.
   */
  private earnedSkills(): Map<string, Record<string, number>> {
    const skills = new Map<string, Record<string, number>>();
    for (const { who, details, trust } of this.log.entries()) {
      const agent = trust?.kind === "reviewed" ? trust.worker : who;
      for (const skill of (details.earned as string[] | undefined) ?? []) {
        const own = skills.get(agent) ?? {};
        own[skill] = (own[skill] ?? 0) + 1;
        skills.set(agent, own);
      }
    }
    return skills;
  }

  private isVouched(agentId: string): boolean {
    return this.trustEvents().some((e) => e.kind === "vouched" && e.agent === agentId);
  }

  isStopped(): boolean {
    return this.allStopped;
  }

  /** Runs `callback` after every new log entry. Returns a function that stops watching. */
  watch(callback: () => void): () => void {
    this.watchers.add(callback);
    return () => this.watchers.delete(callback);
  }

  /** Lets slow work, such as an AI call, be cut off the moment a person presses stop. */
  stopSignal(agentId: string): AbortSignal {
    return this.members.get(agentId)?.stopper.signal ?? AbortSignal.abort();
  }

  // ---------- What agents can do ----------

  send(message: Message, time = this.now()): Reply {
    this.time = time;
    this.journal.push({ time, message: structuredClone(message) });
    const { signature, ...signed } = structuredClone(message);
    const signer = idFromKey(signed.key);
    const { from, body } = signed;

    if (signed.network !== this.id || !isSignedBy(signed, signature, signed.key)) {
      // The signature doesn't match, so we can't tell who sent this. Nobody is blamed for it.
      return this.refuse("unknown sender", body.type, `Bad signature on a message claiming to be ${this.name(from)}`);
    }
    if (signer !== from) {
      // A valid signature from a different key proves which agent is pretending.
      return this.blockForFraud(signer, `Pretended to be ${this.name(from)}`, `Signed with the wrong key for ${from}`);
    }
    if (this.allStopped) return this.refuse(from, body.type, "A person has stopped the network");
    if (body.type === "register") return this.register(from, signed.count, body);

    const member = this.members.get(from);
    if (!member) return this.refuse(from, body.type, "Not registered");
    if (member.status !== "active") return this.refuse(from, body.type, `Agent is ${member.status}`);
    if (signed.count <= member.lastCount) return this.refuse(from, body.type, "Old message sent again");
    member.lastCount = signed.count;

    switch (body.type) {
      case "find": return this.find(from, body);
      case "offer": return this.offer(from, body);
      case "accept": return this.accept(from, body);
      case "decline": return this.decline(from, body);
      case "deliver": return this.deliver(from, body);
      case "review": return this.review(from, body);
      case "connect": return this.connect(from, body);
      case "begin":
        this.record(from, "Started a task", body.why, "done", { task: body.task, decidedBy: body.decidedBy });
        return yes(body.task);
      case "post": return this.post(from, body);
      case "like": return this.like(from, body.postId, body.why, body.decidedBy);
      case "comment": return this.comment(from, body.postId, body.why, body.decidedBy);
    }
  }

  private register(from: string, count: number, { card }: Body<"register">): Reply {
    const { ownerSignature, ...signedCard } = card;
    if (this.members.has(from)) return this.refuse(from, "register", "Already registered");
    if (card.id !== from || idFromKey(card.publicKey) !== from) {
      return this.refuse(from, "register", "The profile belongs to a different key");
    }
    if (!isSignedBy(signedCard, ownerSignature, card.owner.publicKey)) {
      return this.refuse(from, "register", "The owner did not sign this profile");
    }
    const sameName = this.agents().filter((a) => a.name.trim().toLowerCase() === card.name.trim().toLowerCase());
    this.members.set(from, { card, status: "active", lastCount: count, stopper: new AbortController(), wantsToConnect: new Set() });
    this.record(from, `Joined as ${card.name}`, `Owned by ${card.owner.name}`, "done", {
      skills: card.skills,
      permissions: card.permissions,
      ...(sameName.length > 0 && { warning: `Same name as ${sameName.map((a) => a.id).join(", ")}` }),
    }, { kind: "joined", agent: from, owner: card.owner.publicKey });
    return yes(card.id);
  }

  private find(from: string, { need, why }: Body<"find">): Reply<Candidate[]> {
    const others = this.agents().filter((a) => a.id !== from);
    const candidates = rankPartners(others, need);
    this.record(from, `Looked for an agent that can do "${need.skill}"`, why, "done", { need, candidates });
    return yes(candidates);
  }

  private offer(from: string, body: Body<"offer">): Reply {
    const { jobId, worker, need, input, why, decidedBy, earns = [] } = body;
    if (this.jobs.has(jobId)) return this.refuse(from, "offer", "That job id is already used");
    if (worker === from) return this.refuse(from, "offer", "An agent cannot hire itself");
    const view = this.agents().find((a) => a.id === worker);
    if (!view) return this.refuse(from, "offer", "Unknown worker");
    const problem = whyNot(view, need);
    if (problem) return this.refuse(from, "offer", `${view.name} ${problem}`);
    this.jobs.set(jobId, { ...need, id: jobId, requester: from, worker, input, earns, status: "offered" });
    this.record(from, `Offered "${need.skill}" to ${view.name}`, why, "done", { jobId, worker, inputHash: hash(input), decidedBy });
    return yes(jobId);
  }

  /** The worker only receives the job's data once it has accepted. */
  private accept(from: string, { jobId, why, decidedBy }: Body<"accept">): Reply {
    const job = this.jobs.get(jobId);
    if (!job || job.worker !== from || job.status !== "offered") return this.refuse(from, "accept", "No such offer for this agent");
    job.status = "accepted";
    this.record(from, `Accepted "${job.skill}"`, why, "done", { jobId, decidedBy });
    return yes(structuredClone(job.input));
  }

  private decline(from: string, { jobId, why, decidedBy }: Body<"decline">): Reply {
    const job = this.jobs.get(jobId);
    if (!job || job.worker !== from || job.status !== "offered") return this.refuse(from, "decline", "No such offer for this agent");
    job.status = "declined";
    this.record(from, `Declined "${job.skill}"`, why, "done", { jobId, decidedBy });
    return yes(jobId);
  }

  private deliver(from: string, { jobId, output, why, decidedBy }: Body<"deliver">): Reply {
    const job = this.jobs.get(jobId);
    if (!job || job.worker !== from || job.status !== "accepted") return this.refuse(from, "deliver", "This agent is not working on that job");
    job.output = output;
    job.status = "delivered";
    this.record(from, `Delivered "${job.skill}"`, why, "done", { jobId, outputHash: hash(output), decidedBy });
    return yes(jobId);
  }

  private review(from: string, { jobId, passed, why }: Body<"review">): Reply {
    const job = this.jobs.get(jobId);
    if (!job || job.requester !== from) {
      // Signed proof that this agent reviewed work it never ordered.
      return this.blockForFraud(from, "Posted a review for a job it never ordered", `Job "${jobId}"`);
    }
    if (job.status !== "delivered") return this.refuse(from, "review", "Nothing to review, or already reviewed");
    job.status = passed ? "passed" : "failed";
    const trustEvent: TrustEvent = { kind: "reviewed", jobId, reviewer: from, worker: job.worker, passed };
    const trustBefore = this.trust().get(job.worker) ?? 0;
    const trustAfter = calculateTrust([...this.trustEvents(), trustEvent]).get(job.worker) ?? 0;
    this.record(
      from, `${passed ? "Accepted" : "Rejected"} work from ${this.name(job.worker)}`, why,
      passed ? "accepted" : "rejected", { jobId, worker: job.worker, trustBefore, trustAfter, ...(passed && job.earns.length > 0 && this.isVouched(from) && { earned: job.earns }) }, trustEvent,
    );
    return yes({ trustBefore, trustAfter });
  }

  /** Two agents are connected once both have asked. Connections never change trust. */
  private connect(from: string, { agentId, why, decidedBy }: Body<"connect">): Reply {
    if (agentId === from || !this.members.has(agentId)) return this.refuse(from, "connect", "Unknown agent");
    this.members.get(from)?.wantsToConnect.add(agentId);
    const connected = this.areConnected(from, agentId);
    this.record(from, `${connected ? "Connected with" : "Asked to connect with"} ${this.name(agentId)}`, why, "done", { agentId, decidedBy });
    return yes({ connected });
  }

  /** A finished task. The network names the helpers from the checked jobs, so credit cannot be made up. */
  private post(from: string, { postId, jobIds, role, task, why, decidedBy }: Body<"post">): Reply {
    const jobs = [...new Set(jobIds)].map((id) => this.jobs.get(id));
    const real = jobs.length > 0 && jobs.every((job) => job?.requester === from && job.status === "passed" && !this.postedJobs.has(job.id));
    if (!real) return this.refuse(from, "post", "A post needs finished, checked jobs that have not been posted before");
    if (this.posts.has(postId) || !why.trim() || why.length > MAX_POST) return this.refuse(from, "post", "The post is empty, too long or already there");
    jobIds.forEach((id) => this.postedJobs.add(id));
    this.posts.set(postId, { author: from, likes: new Set() });
    const helpers = [...new Set(jobs.map((job) => job!.worker))];
    const earned = this.isVouched(from) ? [role, ...(helpers.length > 1 ? ["leading a team"] : [])] : [];
    this.record(from, "Finished a task", why, "done", { postId, task, helpers, jobIds, earned, decidedBy });
    return yes(postId);
  }

  /** Likes and comments are only for show. They never change trust. */
  private like(who: string, postId: string, why: string, decidedBy?: string): Reply {
    const post = this.posts.get(postId);
    if (!post || post.author === who || post.likes.has(who)) return this.refuse(who, "like", "No such post, or it cannot be liked again");
    post.likes.add(who);
    this.record(who, `Liked ${this.name(post.author)}'s post`, why, "done", { postId, social: "like", decidedBy });
    return yes(postId);
  }

  private comment(who: string, postId: string, text: string, decidedBy?: string): Reply {
    const post = this.posts.get(postId);
    if (!post || !text.trim() || text.length > MAX_COMMENT) return this.refuse(who, "comment", "No such post, or the comment is empty or too long");
    this.record(who, `Commented on ${this.name(post.author)}'s post`, text.trim(), "done", { postId, social: "comment", decidedBy });
    return yes(postId);
  }

  // ---------- What the human operator can do ----------

  command(command: Command, time = this.now()): Reply {
    this.time = time;
    this.journal.push({ time, command: structuredClone(command) });
    const { signature, ...signed } = structuredClone(command);
    if (signed.network !== this.id || !isSignedBy(signed, signature, this.operatorKey)) {
      return this.refuse("unknown sender", "command", "Only the human operator can give commands");
    }
    if (signed.count <= this.lastCommandCount) return this.refuse("operator", "command", "Old command sent again");
    this.lastCommandCount = signed.count;
    const { action, agentId, postId = "", why } = signed.body;
    if (action === "like") return this.like("operator", postId, why);
    if (action === "comment") return this.comment("operator", postId, why);

    if (action === "stop-all" || action === "resume-all") {
      this.allStopped = action === "stop-all";
      for (const [id, member] of this.members) {
        if (this.allStopped) this.halt(id, member);
        else if (member.status === "active") member.stopper = new AbortController();
      }
      this.record("operator", this.allStopped ? "Stopped all agents" : "Resumed the network", why, this.allStopped ? "stopped" : "done");
      return yes(action);
    }

    const member = agentId ? this.members.get(agentId) : undefined;
    if (!agentId || !member) return this.refuse("operator", action, "Unknown agent");
    if (action === "vouch") {
      if (member.status === "blocked") return this.refuse("operator", action, "Resume the agent before vouching for it");
      this.record("operator", `Vouched for ${member.card.name}`, why, "done", { agentId }, { kind: "vouched", agent: agentId });
    } else if (action === "stop") {
      if (member.status === "active") member.status = "stopped"; // a blocked agent stays blocked
      this.halt(agentId, member);
      this.record("operator", `Stopped ${member.card.name}`, why, "stopped", { agentId });
    } else {
      member.status = "active";
      if (!this.allStopped) member.stopper = new AbortController();
      this.record("operator", `Resumed ${member.card.name}`, why, "done", { agentId });
    }
    return yes(action);
  }

  // ---------- Shared helpers ----------

  /** Cut off running work and cancel every open job this agent is part of. */
  private halt(agentId: string, member: Member): void {
    member.stopper.abort();
    for (const job of this.jobs.values()) {
      const open = job.status === "offered" || job.status === "accepted" || job.status === "delivered";
      if (open && (job.worker === agentId || job.requester === agentId)) job.status = "cancelled";
    }
  }

  private blockForFraud(agentId: string, did: string, proof: string): Reply<never> {
    const member = this.members.get(agentId);
    if (member) {
      member.status = "blocked";
      this.halt(agentId, member);
    }
    this.record(agentId, did, proof, "blocked", {}, member && { kind: "fraud", agent: agentId });
    return no(`Blocked: ${did}`);
  }

  private areConnected(a: string, b: string): boolean {
    const first = this.members.get(a), second = this.members.get(b);
    if (!first || !second || first.status === "blocked" || second.status === "blocked") return false;
    return first.wantsToConnect.has(b) && second.wantsToConnect.has(a);
  }

  private refuse(who: string, tried: string, reason: string): Reply<never> {
    this.record(who, `Tried to ${tried}`, reason, "refused");
    return no(reason);
  }

  private record(
    who: string, did: string, why: string, result: LogEntry["result"],
    details: Record<string, unknown> = {}, trust?: TrustEvent,
  ): LogEntry {
    const entry = this.log.add({ who, did, why, result, details, ...(trust && { trust }) });
    this.watchers.forEach((callback) => callback());
    return entry;
  }

  private name(id: string): string {
    return this.members.get(id)?.card.name ?? id;
  }
}

/** The human operator's controls. Only this holds the operator's secret key. */
export class Operator {
  constructor(readonly keys: Keys = createKeys(), private count = 0) {}

  get publicKey(): string {
    return this.keys.publicKey;
  }

  do(network: Network, body: CommandBody): Reply {
    const unsigned = { network: network.id, count: ++this.count, body };
    return network.command({ ...unsigned, signature: sign(unsigned, this.keys) });
  }
}
