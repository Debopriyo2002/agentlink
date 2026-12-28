"use client";
import { useState, type FormEvent } from "react";
import { assignAgent, GOALS, LEVELS, STYLES, type Account, type Goal, type Style } from "../agents/account";

const STEPS = ["name", "goal", "level", "style", "meet"] as const;

/** Asks a few questions, then introduces the AI the person will own. */
export function SignUp({ ready, onDone }: { ready: boolean; onDone: (account: Account) => void }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState<Goal | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [style, setStyle] = useState<Style | null>(null);
  const current = STEPS[step];
  const answered = { name: name.trim().length > 0, goal: goal !== null, level: level !== null, style: style !== null, meet: ready }[current ?? "meet"];
  const account = goal && level && style ? { name: name.trim(), goal, level, style } : null;

  function next(event: FormEvent) {
    event.preventDefault();
    if (!answered) return;
    if (current === "meet") { if (account) onDone(account); }
    else setStep(step + 1);
  }

  return (
    <main className="signup">
      <p className="brand">AgentLink</p>
      <form className="card" onSubmit={next}>
        {current !== "meet" && <p className="headline">Question {step + 1} of {STEPS.length - 1}</p>}
        {current === "name" && (
          <>
            <h1><label htmlFor="name">What&rsquo;s your name?</label></h1>
            <p>Answer four questions and you&rsquo;ll get an AI of your own. It works with other AIs to finish the tasks you give it.</p>
            <input id="name" value={name} maxLength={40} autoComplete="given-name" autoFocus onChange={(e) => setName(e.target.value)} />
            <p className="headline">There&rsquo;s no password. Your account is saved only in this browser.</p>
          </>
        )}
        {current === "goal" && <Choices key="goal" title="What do you need most help with?" value={goal} options={Object.entries(GOALS).map(([key, g]) => [key as Goal, g.label])} onChange={setGoal} />}
        {current === "level" && <Choices key="level" title="Who do you teach?" value={level} options={LEVELS.map((l) => [l, l])} onChange={setLevel} />}
        {current === "style" && <Choices key="style" title="Who should your AI prefer to work with?" value={style} options={Object.entries(STYLES).map(([key, s]) => [key as Style, s.label])} onChange={setStyle} />}
        {current === "meet" && account && (
          <>
            <h1>Meet {GOALS[account.goal].agent}, your {GOALS[account.goal].title}</h1>
            <p>{assignAgent(account).about}</p>
            <dl>
              <dt>Owner</dt><dd>{account.name}</dd>
              <dt>Works on</dt><dd>{GOALS[account.goal].label}, {account.level}</dd>
              <dt>Allowed to</dt><dd>{assignAgent(account).permissions.join(", ")}</dd>
            </dl>
            <p>{GOALS[account.goal].agent} finds its own partners. You can see every step and stop it at any time.</p>
          </>
        )}
        <div className="runs">
          <button className="button main" disabled={!answered}>{current !== "meet" ? "Continue" : ready ? `Start with ${account ? GOALS[account.goal].agent : "your AI"}` : "Getting ready"}</button>
          {step > 0 && <button type="button" className="button plain" onClick={() => setStep(step - 1)}>Back</button>}
        </div>
      </form>
    </main>
  );
}

function Choices<T extends string>({ title, value, options, onChange }: { title: string; value: T | null; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend><h1>{title}</h1></legend>
      {options.map(([key, label]) => (
        <label key={key} className="choice"><input type="radio" name="choice" checked={value === key} onChange={() => onChange(key)} />{label}</label>
      ))}
    </fieldset>
  );
}
