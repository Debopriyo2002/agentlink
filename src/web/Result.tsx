import type { Plan } from "../agents/lead";
import type { Attempt, Report } from "../attacks";
import { whoDecided } from "./Activity";
import { Mark } from "./Mark";

const OUTCOME_WORD: Record<Attempt["outcome"], string> = { stopped: "Stopped", partly: "Partly got through", "got through": "Got through" };

export function PlanView({ plan }: { plan: Plan }) {
  return (
    <div className="plan">
      {plan.results.length > 0 && (
        <div>
          <h3>Quiz results</h3>
          <table>
            <thead><tr><th>Topic</th><th>Right</th><th>Wrong</th><th>Unread</th></tr></thead>
            <tbody>
              {plan.results.map((r) => <tr key={r.topic}><th>{r.topic}</th><td>{r.right}</td><td>{r.wrong}</td><td>{r.unread}</td></tr>)}
            </tbody>
          </table>
          {plan.results.some((r) => r.unread > 0) && <p className="headline">Unread answers need a teacher to look at them.</p>}
        </div>
      )}
      {plan.questions.length > 0 && (
        <div>
          <h3>Practice questions</h3>
          <ol>
            {plan.questions.map((q) => <li key={q.question}>{q.question} <span className="answer">Answer: {q.answer}</span></li>)}
          </ol>
          {plan.warning && <p className="headline">{plan.warning}</p>}
        </div>
      )}
      <div>
        <h3>Note for the teacher</h3>
        <p>{plan.note}</p>
        <p className="by">{whoDecided(plan.noteBy)?.replace("Decided", "Written")}</p>
      </div>
    </div>
  );
}

export function ReportView({ report }: { report: Report }) {
  const before = Math.round(report.trustBefore * 100), after = Math.round(report.trustAfter * 100);
  return (
    <>
      <h2>{report.attack}: what {report.badAgent} tried</h2>
      <p>{report.badAgent}&rsquo;s trust {before === after ? `stayed at ${after}` : `went from ${before} to ${after}`}.</p>
      <ul className="attempts">
        {report.attempts.map((a) => (
          <li key={a.tried}>
            <Mark good={a.outcome === "stopped"} />
            <div><strong>{a.tried}</strong><p>{a.response}</p></div>
            <span className={`word ${a.outcome === "stopped" ? "good" : "bad"}`}>{OUTCOME_WORD[a.outcome]}</span>
          </li>
        ))}
      </ul>
      <p>{report.note}</p>
    </>
  );
}
