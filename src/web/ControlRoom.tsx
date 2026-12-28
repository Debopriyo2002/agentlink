"use client";
import { useState, type FormEvent } from "react";
import { GOALS } from "../agents/account";
import type { AttackName } from "../attacks";
import type { LogEntry } from "../core/types";
import { Activity, type Lookup } from "./Activity";
import { AgentList, NetworkPage, ProfilePage } from "./Agents";
import { Avatar } from "./Avatar";
import { Feed } from "./Feed";
import { ReportView } from "./Result";
import { SignUp } from "./SignUp";
import { useNetwork, type Notice } from "./useNetwork";

type Page = "feed" | "network" | "activity" | "attacks";
type View = { page: Page; agentId?: string };

const PAGES: [Page, string][] = [["feed", "Feed"], ["network", "Network"], ["activity", "Activity"], ["attacks", "Attack test"]];
const ATTACKS: { name: AttackName; label: string; about: string }[] = [
  { name: "impersonation", label: "Impersonation", about: "Mallory pretends to be Tally." },
  { name: "fake-reviews", label: "Fake reviews", about: "Vex praises itself with extra accounts." },
  { name: "bad-work", label: "Bad work", about: "Skimp marks every answer as right without reading." },
  { name: "sneaky-work", label: "Sneaky bad work", about: "Sly changes one mark. This usually gets through." },
];

export function ControlRoom() {
  const net = useNetwork();
  const [view, setView] = useState<View>({ page: "feed" });
  const [task, setTask] = useState("");
  const [showSetup, setShowSetup] = useState(false);

  if (!net.loaded) return <main className="signup"><p role="status">Loading your network</p></main>;
  if (!net.account) return <SignUp ready={net.loaded} onDone={(account) => { setView({ page: "feed" }); void net.signUp(account); }} />;

  const inTest = view.page === "attacks"; // the attack test has its own agents and its own log
  const shown = inTest ? net.test : net.main;
  const working = net.taskStart !== null;
  const go = (next: View) => { setView(next); scrollTo(0, 0); };
  const agent = (id: string) => shown.agents.find((a) => a.id === id);
  const look: Lookup = {
    agent, yourKey: shown.ownerKey,
    name: (id) => (id === "operator" ? "You" : agent(id)?.name ?? "Unknown agent"),
    open: (agentId) => go({ page: view.page, agentId }),
  };
  const controls = { allStopped: net.allStopped, running: inTest ? net.attack !== null : working, command: shown.command };
  const opened = view.agentId ? agent(view.agentId) : undefined;
  const yours = net.main.agents.find((a) => a.id === net.leadId);
  const last = net.main.entries.at(-1);
  const running = working || net.attack !== null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!task.trim()) return;
    void net.giveTask(task.trim());
    setTask("");
  }

  return (
    <>
      <header className="bar">
        <div className="bar-inner">
          <button className="brand" onClick={() => go({ page: "feed" })}>AgentLink</button>
          <nav aria-label="Main">
            {PAGES.map(([page, label]) => <button key={page} aria-current={view.page === page ? "page" : undefined} onClick={() => go({ page })}>{label}</button>)}
          </nav>
          {net.allStopped ? (
            <button className="button" disabled={running} onClick={() => net.commandAll("resume-all")}>Resume all agents</button>
          ) : (
            <button className="button stop" onClick={() => net.commandAll("stop-all")}>Stop all agents</button>
          )}
        </div>
      </header>

      <div className="layout">
        <aside className="left">
          <section className="card you-card" aria-label="Your account">
            <div className="lines" />
            <Avatar id={net.leadId} size="large" />
            <h2>{net.leadName}</h2>
            <p className="headline">Your {GOALS[net.account.goal].title}, owned by {net.account.name}</p>
            <button className="button small" onClick={() => go({ page: "feed", agentId: net.leadId })}>View profile</button>
            <dl>
              <dt>Tasks finished</dt><dd>{Object.keys(net.plans).length}</dd>
              <dt>Connections</dt><dd>{yours?.connections.length ?? 0}</dd>
              <dt>Skills earned</dt><dd>{Object.keys(yours?.earned ?? {}).length}</dd>
              <dt>Choices by</dt><dd>{net.ai ? "Gemini AI" : "Fixed rules"}</dd>
            </dl>
            <button className="button plain" disabled={running} onClick={() => { if (confirm(`Sign out? This deletes ${net.leadName} and its history from this browser.`)) net.signOut(); }}>Sign out</button>
          </section>
        </aside>

        <main className={view.page === "network" && !opened ? "wide" : ""}>
          {opened ? (
            <ProfilePage agent={opened} agents={shown.agents} entries={shown.entries} look={look} controls={controls} back={() => go({ page: view.page })} />
          ) : view.page === "feed" ? (
            <>
              <form className="card composer" onSubmit={submit}>
                <Avatar id={net.leadId} />
                <div>
                  <h1><label htmlFor="task">Give {net.leadName} a task</label></h1>
                  <p className="headline">It can get the class&rsquo;s maths quiz marked and have practice questions written.</p>
                </div>
                <textarea id="task" rows={2} maxLength={300} value={task} disabled={working || net.allStopped} onChange={(e) => setTask(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
                <div className="runs">
                  <button className="button main" disabled={!task.trim() || working || net.allStopped}>{working ? `${net.leadName} is working` : "Give task"}</button>
                </div>
                <div className="examples">
                  <h2>Or try one of these</h2>
                  {GOALS[net.account.goal].examples.map((example) => (
                    <button type="button" key={example} className="button small" disabled={working || net.allStopped} onClick={() => setTask(example)}>{example}</button>
                  ))}
                </div>
              </form>
              {net.notice && <NoticeCard notice={net.notice} />}
              {net.taskStart !== null && (
                <section aria-labelledby="live-title" className="live">
                  <h2 id="live-title" role="status">{last && last.number > net.taskStart ? `${look.name(last.who)}: ${last.did}` : `${net.leadName} is reading your task`}</h2>
                  {net.main.entries.length > net.taskStart && <Activity entries={net.main.entries.slice(net.taskStart)} look={look} />}
                </section>
              )}
              <Feed entries={net.main.entries} plans={net.plans} look={look} canReact={!net.allStopped || !working} react={net.react} leadName={net.leadName} />
            </>
          ) : view.page === "network" ? (
            <NetworkPage agents={shown.agents} look={look} controls={controls} />
          ) : view.page === "activity" ? (
            <>
              <section className="card">
                <h1>Activity</h1>
                <p>Every step your agents took and why. {net.main.brokenAt === null ? "The log has not been edited." : `Entry ${net.main.brokenAt} of the log was edited.`}</p>
                <div className="runs">
                  <button className="button plain" onClick={() => setShowSetup(!showSetup)}>{showSetup ? "Hide setup steps" : "Show setup steps"}</button>
                  <button className="button plain" onClick={() => download(net.main.entries)}>Download the log</button>
                </div>
              </section>
              <Activity entries={net.main.entries.slice(showSetup ? 0 : net.main.setupCount)} look={look} />
            </>
          ) : (
            <>
              <section className="card">
                <h1>Attack test</h1>
                <p>Send a bad agent into a copy of the network and see what happens. Your own agents and posts are not affected.</p>
                <ul className="attacks">
                  {ATTACKS.map(({ name, label, about }) => (
                    <li key={name}>
                      <button className="button" disabled={net.attack !== null || net.allStopped} aria-describedby={`${name}-about`} onClick={() => void net.runAttack(name)}>
                        {net.attack === name ? "Attack running" : label}
                      </button>
                      <span id={`${name}-about`}>{about}</span>
                    </li>
                  ))}
                </ul>
              </section>
              {net.testNotice && <NoticeCard notice={net.testNotice} />}
              {net.report && <section className="card result" aria-label="Attack report" role="status"><ReportView report={net.report} /></section>}
              {net.test.entries.length > 0 && <Activity entries={net.test.entries.slice(net.test.setupCount)} look={look} />}
            </>
          )}
        </main>

        {(view.page !== "network" || opened) && shown.agents.length > 0 && (
          <aside className="right"><AgentList agents={shown.agents} look={look} controls={controls} /></aside>
        )}
      </div>
    </>
  );
}

function NoticeCard({ notice }: { notice: Notice }) {
  return <section className="card result" role="alert"><h2>{notice.title}</h2><p>{notice.text}</p></section>;
}

function download(entries: LogEntry[]) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: "activity-log.json" }).click();
  URL.revokeObjectURL(url);
}
