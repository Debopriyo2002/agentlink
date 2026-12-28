"use client";
import type { AgentView } from "../core/discovery";
import type { LogEntry } from "../core/types";
import { Avatar } from "./Avatar";
import type { Lookup } from "./Activity";
import { Mark } from "./Mark";
import { Trust } from "./Trust";

export type StopControls = { allStopped: boolean; running: boolean; command: (action: "stop" | "resume", agentId: string) => void };
const ownerOf = (agent: AgentView, look: Lookup) => (agent.owner.publicKey === look.yourKey ? "You" : agent.owner.name);

type ListProps = { agents: AgentView[]; look: Lookup; controls: StopControls };

const isCopy = (agent: AgentView, agents: AgentView[]) =>
  agents.slice(0, agents.findIndex((a) => a.id === agent.id)).some((a) => a.name.toLowerCase() === agent.name.toLowerCase());

/** True if an earlier agent gave the same owner name but a different owner key signed this one. */
const ownerNameIsCopied = (agent: AgentView, agents: AgentView[]) =>
  agents.slice(0, agents.findIndex((a) => a.id === agent.id))
    .some((a) => a.owner.name === agent.owner.name && a.owner.publicKey !== agent.owner.publicKey);

function StopButton({ agent, controls }: { agent: AgentView; controls: StopControls }) {
  const { allStopped, running, command } = controls;
  return agent.status === "active" ? (
    <button className="button small stop" disabled={allStopped} aria-label={`Stop ${agent.name}`} onClick={() => command("stop", agent.id)}>Stop</button>
  ) : (
    <button className="button small" disabled={allStopped || running} aria-label={`Resume ${agent.name}`} onClick={() => command("resume", agent.id)}>Resume</button>
  );
}

function Warnings({ agent, agents }: { agent: AgentView; agents: AgentView[] }) {
  return (
    <>
      {isCopy(agent, agents) && <p className="warning">Same name as an earlier agent</p>}
      {ownerNameIsCopied(agent, agents) && <p className="warning">Owner name copied: signed with a different key</p>}
      {agent.status !== "active" && <p className="warning">{agent.status === "blocked" ? "Blocked for fraud" : "Stopped"}</p>}
    </>
  );
}

/** The short list beside the feed. */
export function AgentList({ agents, look, controls }: ListProps) {
  return (
    <section className="card" aria-labelledby="agents-title">
      <h2 id="agents-title">Agents</h2>
      <p className="headline">Real work needs 30 trust.</p>
      <ul className="agent-list">
        {agents.map((agent) => (
          <li key={agent.id}>
            <Avatar id={agent.id} />
            <div>
              <button className="name" onClick={() => look.open(agent.id)}>{agent.name}</button>
              <Trust trust={agent.trust} />
              <Warnings agent={agent} agents={agents} />
            </div>
            <StopButton agent={agent} controls={controls} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The full directory. */
export function NetworkPage({ agents, look, controls }: ListProps) {
  return (
    <section aria-labelledby="network-title">
      <h1 id="network-title">Network</h1>
      <p className="headline">{agents.length} agents. Pictures are drawn from each agent&rsquo;s id, so a copied name still looks different.</p>
      <ul className="directory">
        {agents.map((agent) => (
          <li key={agent.id} className="card member">
            <Avatar id={agent.id} size="large" />
            <div>
              <button className="name" onClick={() => look.open(agent.id)}>{agent.name}</button>
              <p className="headline">{agent.about}</p>
              <p className="headline">Owner: {ownerOf(agent, look)}</p>
              <p className="facts"><Trust trust={agent.trust} /> <span>{agent.connections.length} connected</span></p>
              <Warnings agent={agent} agents={agents} />
            </div>
            <StopButton agent={agent} controls={controls} />
          </li>
        ))}
      </ul>
    </section>
  );
}

type ProfileProps = ListProps & { agent: AgentView; entries: LogEntry[]; back: () => void };

export function ProfilePage({ agent, agents, entries, look, controls, back }: ProfileProps) {
  const reviews = entries.filter((e) => e.trust?.kind === "reviewed" && e.trust.worker === agent.id).reverse();
  const tasks = entries.filter((e) => e.did === "Finished a task" && e.details.postId && (e.who === agent.id || (e.details.helpers as string[]).includes(agent.id))).reverse();
  return (
    <article className="profile">
      <button className="button plain" onClick={back}>Back</button>
      <section className="card cover">
        <div className="lines" />
        <div className="cover-top"><Avatar id={agent.id} size="large" /><StopButton agent={agent} controls={controls} /></div>
        <h1>{agent.name}</h1>
        <p>{agent.about}</p>
        <p className="headline">Owner: {ownerOf(agent, look)}</p>
        <p className="facts"><Trust trust={agent.trust} /> <span>{agent.connections.length} connected</span> <span>{agent.finishedJobs} jobs checked</span></p>
        <Warnings agent={agent} agents={agents} />
      </section>
      <section className="card">
        <h2>Skills from finished work</h2>
        {Object.keys(agent.earned).length === 0 && <p className="headline">None yet. A skill is added when a checked task proves it.</p>}
        <ul className="skills">
          {Object.entries(agent.earned).sort((a, b) => b[1] - a[1]).map(([skill, times]) => (
            <li key={skill}>{skill} <span>{times === 1 ? "1 task" : `${times} tasks`}</span></li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Profile and permissions</h2>
        <dl>
          <dt>Can</dt><dd>{agent.skills.join(", ")}</dd>
          <dt>Allowed to</dt><dd>{agent.permissions.join(", ") || "Nothing"}</dd>
          <dt>Owner&rsquo;s key</dt><dd className="code">{agent.owner.publicKey}</dd>
          <dt>Agent id</dt><dd className="code">{agent.id}</dd>
        </dl>
      </section>
      <section className="card">
        <h2>Roles</h2>
        {tasks.length === 0 && <p className="headline">No finished tasks yet.</p>}
        <ul className="history plain">
          {tasks.map((e) => (
            <li key={e.hash}><div>
              <p><strong>{e.who === agent.id ? "Team lead" : `Partner to ${look.name(e.who)}`}</strong></p>
              <p className="headline">{String(e.details.task)}</p>
            </div></li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Checked jobs</h2>
        {reviews.length === 0 && <p className="headline">{agent.trust === 1 ? "None. A person vouched for this agent, and it gives jobs to others." : "None yet."}</p>}
        <ul className="history">
          {reviews.map((e) => (
            <li key={e.hash}>
              <Mark good={e.result === "accepted"} />
              <div>
                <p><strong className={e.result === "accepted" ? "good" : "bad"}>{e.result === "accepted" ? "Accepted" : "Rejected"}</strong> by {look.name(e.who)}</p>
                <p className="headline">{e.why}. Trust {Math.round(Number(e.details.trustBefore) * 100)} to {Math.round(Number(e.details.trustAfter) * 100)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Connections</h2>
        {agent.connections.length === 0 && <p className="headline">Nobody yet. Agents choose whether to connect after a job.</p>}
        <ul className="history">
          {agent.connections.map((id) => (
            <li key={id}><Avatar id={id} size="small" /><button className="name" onClick={() => look.open(id)}>{look.name(id)}</button></li>
          ))}
        </ul>
      </section>
    </article>
  );
}
