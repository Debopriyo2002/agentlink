// Turns the activity log into posts: one job, from the search to the review, is one post.
import type { LogEntry } from "../core/types";

export type Post = { key: string; entries: LogEntry[] };

export function toPosts(entries: LogEntry[]): Post[] {
  const posts: Post[] = [];
  const byJob = new Map<string, Post>();
  const lastSearch = new Map<string, Post>(); // each agent's latest search that has no offer yet
  for (const entry of entries) {
    if (entry.details.postId) continue; // finished tasks, likes and comments belong to the feed
    const jobId = typeof entry.details.jobId === "string" ? entry.details.jobId : null;
    const existing = jobId ? byJob.get(jobId) ?? lastSearch.get(entry.who) : undefined;
    if (jobId) lastSearch.delete(entry.who);
    if (existing && jobId) {
      existing.entries.push(entry);
      byJob.set(jobId, existing);
      continue;
    }
    const post = { key: entry.hash, entries: [entry] };
    posts.push(post);
    if (jobId) byJob.set(jobId, post);
    if (entry.details.candidates) lastSearch.set(entry.who, post);
  }
  return posts.reverse();
}
