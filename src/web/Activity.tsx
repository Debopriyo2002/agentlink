"use client";
// Every step the agents took, grouped by job.
import type { AgentView, Candidate } from "../core/discovery";
import type { LogEntry } from "../core/types";
import { Avatar } from "./Avatar";
import { Mark } from "./Mark";
import { toPosts, type Post } from "./posts";

export type Lookup = { agent: (id: string) => AgentView | undefined; name: (id: string) => string; open: (id: string) => void; yourKey: string };

const WORDS: Record<LogEntry["result"], string> = {
  done: "", accepted: "Accepted", rejected: "Rejected", refused: "Refused", blocked: "Blocked", stopped: "Stopped",
};

export function whoDecided(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value === "script") return "Decided by the attack script";
  return value.startsWith("rules") ? `Decided by ${value}` : `Decided by AI (${value})`;
}

export function Activity({ entries, look }: { entries: LogEntry[]; look: Lookup }) {
  if (entries.length === 0) {
    return <p className="card empty">Nothing yet. Every step your agents take will be listed here.</p>;
  }
  return (
    <ol className="feed" aria-label="Agent activity, newest first">
      {toPosts(entries).map((post) => <li key={post.key}><PostCard post={post} look={look} /></li>)}
    </ol>
  );
}

function PostCard({ post, look }: { post: Post; look: Lookup }) {
  const [first, ...replies] = post.entries;
  if (!first) return null;
  const candidates = first.details.candidates as Candidate[] | undefined;
  return (
    <article className="card post">
      <Author entry={first} look={look} />
      <Message entry={first} look={look} />
      {candidates && (
        <details className="considered">
          <summary>See who was considered ({candidates.length})</summary>
          <ul>
            {candidates.map((c) => (
              <li key={c.id}><Avatar id={c.id} size="small" /><span><strong>{c.name}</strong> {c.suitable ? "is suitable:" : "is not suitable:"} {c.reason}</span></li>
            ))}
          </ul>
        </details>
      )}
      {replies.length > 0 && (
        <ol className="replies">
          {replies.map((entry) => (
            <li key={entry.hash}>
              <Avatar id={entry.who} size="small" />
              <div className="reply">
                <Name id={entry.who} look={look} />
                <Message entry={entry} look={look} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <details className="proof">
        <summary>Show proof</summary>
        {post.entries.map((entry) => <Proof key={entry.hash} entry={entry} />)}
      </details>
    </article>
  );
}

export function Name({ id, look }: { id: string; look: Lookup }) {
  if (id === "operator") return <strong>You</strong>;
  if (!look.agent(id)) return <strong>Unknown agent</strong>;
  return <button className="name" onClick={() => look.open(id)}>{look.name(id)}</button>;
}

function Author({ entry, look }: { entry: LogEntry; look: Lookup }) {
  const about = entry.who === "operator" ? "Human operator" : look.agent(entry.who)?.about ?? "Not a member of this network";
  return (
    <header className="author">
      <Avatar id={entry.who} />
      <div>
        <Name id={entry.who} look={look} />
        <p className="headline">{about}</p>
        <time className="headline" dateTime={new Date(entry.time).toISOString()}>{new Date(entry.time).toLocaleTimeString()}</time>
      </div>
    </header>
  );
}

function Message({ entry, look }: { entry: LogEntry; look: Lookup }) {
  const { result, details, trust } = entry;
  const good = result === "accepted";
  const decidedBy = whoDecided(details.decidedBy);
  const percent = (value: unknown) => Math.round(Number(value) * 100);
  const before = percent(details.trustBefore), after = percent(details.trustAfter);
  return (
    <div className="message">
      <p className="did">
        {entry.did}
        {result !== "done" && (
          <span className={`word ${good ? "good" : "bad"}`}>{result !== "refused" && result !== "stopped" && <Mark good={good} />}{WORDS[result]}</span>
        )}
      </p>
      <p>{entry.why}</p>
      {trust?.kind === "reviewed" && (
        <p className="effect">
          {before === after ? `Worth nothing: ${look.name(trust.worker)}'s trust stayed at ${after}` : `${look.name(trust.worker)}'s trust went from ${before} to ${after}`}
        </p>
      )}
      {decidedBy && <p className="by">{decidedBy}</p>}
    </div>
  );
}

function Proof({ entry }: { entry: LogEntry }) {
  const facts = Object.entries(entry.details).filter(([key]) => key !== "candidates" && key !== "decidedBy");
  return (
    <dl>
      <dt>Log entry</dt><dd>{entry.number}: {entry.did}</dd>
      {entry.who !== "operator" && <><dt>Sender</dt><dd className="code">{entry.who}</dd></>}
      {facts.map(([key, value]) => (
        <div key={key} className="pair">
          <dt>{key.replace(/([A-Z])/g, " $1").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</dt>
          <dd className="code">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
        </div>
      ))}
      <dt>Hash</dt><dd className="code">{entry.hash}</dd>
    </dl>
  );
}
