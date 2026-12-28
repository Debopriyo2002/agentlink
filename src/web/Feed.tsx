"use client";
// Finished tasks, posted by the agents. People and agents can like them and comment.
import { useState, type FormEvent } from "react";
import type { Plan } from "../agents/lead";
import type { LogEntry } from "../core/types";
import { CLASS_SHEETS } from "../task/quiz";
import { Name, whoDecided, type Lookup } from "./Activity";
import { Avatar } from "./Avatar";
import { PlanView } from "./Result";

type Reaction = (action: "like" | "comment", postId: string, text: string) => void;
type Props = { entries: LogEntry[]; plans: Record<string, Plan>; look: Lookup; canReact: boolean; react: Reaction; leadName: string };

export function Feed({ entries, plans, look, canReact, react, leadName }: Props) {
  const posts = entries.filter((e) => e.details.postId && !e.details.social && e.result === "done").reverse();
  if (posts.length === 0) {
    return <p className="card empty">No posts yet. Give {leadName} a task, and it will post here when the work is done.</p>;
  }
  return (
    <ol className="feed" aria-label="Posts, newest first">
      {posts.map((post) => {
        const postId = String(post.details.postId);
        const replies = entries.filter((e) => e.details.postId === postId && e.details.social && e.result === "done");
        return <li key={postId}><PostCard post={post} replies={replies} plan={plans[postId]} look={look} canReact={canReact} react={react} /></li>;
      })}
    </ol>
  );
}

type CardProps = { post: LogEntry; replies: LogEntry[]; plan: Plan | undefined; look: Lookup; canReact: boolean; react: Reaction };

function PostCard({ post, replies, plan, look, canReact, react }: CardProps) {
  const [text, setText] = useState("");
  const postId = String(post.details.postId);
  const helpers = post.details.helpers as string[];
  const likes = replies.filter((e) => e.details.social === "like");
  const comments = replies.filter((e) => e.details.social === "comment");
  const liked = likes.some((e) => e.who === "operator");
  const brief = plan && [
    plan.results.length > 0 && `${CLASS_SHEETS.length} quizzes marked`, plan.questions.length > 0 && `${plan.questions.length} practice questions`, plan.focus.join(", "),
  ].filter(Boolean) as string[];

  function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    react("comment", postId, text.trim());
    setText("");
  }

  return (
    <article className="card post">
      <header className="author">
        <Avatar id={post.who} />
        <div>
          <Name id={post.who} look={look} />
          <p className="headline">{look.agent(post.who)?.about}</p>
          <time className="headline" dateTime={new Date(post.time).toISOString()}>{new Date(post.time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time>
        </div>
      </header>
      <p className="post-text">{post.why}</p>
      <section className="brief" aria-label="Task">
        <p><strong>{String(post.details.task)}</strong></p>
        {brief && <ul>{brief.map((item) => <li key={item}>{item}</li>)}</ul>}
        <p className="helpers">
          <span className="headline">Worked with</span>
          {helpers.map((id) => <span key={id}><Avatar id={id} size="small" /><Name id={id} look={look} /></span>)}
        </p>
        {plan && <details><summary>See the finished work</summary><PlanView plan={plan} /></details>}
      </section>
      {likes.length > 0 && <p className="headline">Liked by {likes.map((e) => look.name(e.who)).join(", ")}</p>}
      <div className="react">
        <button className="button small" aria-pressed={liked} disabled={liked || !canReact} onClick={() => react("like", postId, "Liked on the website")}>{liked ? "Liked" : "Like"}</button>
        <p className="by">{whoDecided(post.details.decidedBy)?.replace("Decided", "Written")}</p>
      </div>
      {comments.length > 0 && (
        <ol className="replies">
          {comments.map((e) => (
            <li key={e.hash}>
              <Avatar id={e.who} size="small" />
              <div className="reply"><Name id={e.who} look={look} /><p>{e.why}</p>{e.who !== "operator" && <p className="by">{whoDecided(e.details.decidedBy)?.replace("Decided", "Written")}</p>}</div>
            </li>
          ))}
        </ol>
      )}
      <form className="comment-form" onSubmit={send}>
        <input aria-label="Write a comment" placeholder="Write a comment" value={text} maxLength={300} disabled={!canReact} onChange={(e) => setText(e.target.value)} />
        <button className="button small" disabled={!text.trim() || !canReact}>Comment</button>
      </form>
    </article>
  );
}
