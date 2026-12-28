export type Risk = "low" | "high";

/** An agent's public profile. */
export type Card = {
  id: string;
  name: string;
  about: string;
  publicKey: string;
  owner: { name: string; publicKey: string };
  skills: string[];
  permissions: string[];
  ownerSignature: string;
};

/** What a job requires from the agent who does it. */
export type Need = { skill: string; permission: string; risk: Risk };

export type Job = Need & {
  id: string;
  requester: string;
  worker: string;
  input: unknown;
  output?: unknown;
  earns: string[]; // skills this job proves, if it passes
  status: "offered" | "declined" | "accepted" | "delivered" | "passed" | "failed" | "cancelled";
};

/** Shown to people in the activity log: the reason, and whether AI or fixed rules decided. */
type Reason = { why: string; decidedBy?: string };

/** Everything an agent can ask the network to do. */
export type MessageBody =
  | { type: "register"; card: Card }
  | ({ type: "find"; need: Need } & Reason)
  | ({ type: "offer"; jobId: string; worker: string; need: Need; input: unknown; earns?: string[] } & Reason)
  | ({ type: "accept"; jobId: string } & Reason)
  | ({ type: "decline"; jobId: string } & Reason)
  | ({ type: "deliver"; jobId: string; output: unknown } & Reason)
  | ({ type: "review"; jobId: string; passed: boolean } & Reason)
  | ({ type: "connect"; agentId: string } & Reason)
  | ({ type: "begin"; task: string } & Reason)
  | ({ type: "post"; postId: string; jobIds: string[]; role: string; task: string } & Reason) // why = the post's text
  | ({ type: "like"; postId: string } & Reason)
  | ({ type: "comment"; postId: string } & Reason); // why = the comment's text

export type Message = {
  network: string;
  from: string; // who the sender claims to be
  key: string; // the public key that signed this message
  count: number;
  body: MessageBody;
  signature: string;
};

/** Everything the human operator can do. */
export type CommandBody = {
  action: "stop" | "resume" | "stop-all" | "resume-all" | "vouch" | "like" | "comment";
  agentId?: string;
  postId?: string;
  why: string;
};
export type Command = { network: string; count: number; body: CommandBody; signature: string };

/** Everything ever sent to a network. Sending it all again rebuilds the same network. */
export type Journal = ({ time: number } & ({ message: Message } | { command: Command }))[];

/** Log details that change trust. The trust score is worked out from these and nothing else. */
export type TrustEvent =
  | { kind: "joined"; agent: string; owner: string }
  | { kind: "vouched"; agent: string }
  | { kind: "reviewed"; jobId: string; reviewer: string; worker: string; passed: boolean }
  | { kind: "fraud"; agent: string };

export type LogEntry = {
  number: number;
  time: number;
  who: string;
  did: string;
  why: string;
  result: "done" | "accepted" | "rejected" | "refused" | "blocked" | "stopped";
  details: Record<string, unknown>;
  trust?: TrustEvent;
  previousHash: string;
  hash: string;
};

export type Reply<T = unknown> = { ok: true; data: T } | { ok: false; reason: string };
