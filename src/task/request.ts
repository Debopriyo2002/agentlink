// What the owner is asking for, in a form the lead can act on.
import { TOPICS } from "./questions";

export type Request = { mark: boolean; write: boolean; topics: string[]; perTopic: number; theme: string | null; why: string };

const MAX_PER_TOPIC = 5;
const MAX_TOPICS = 4;
const limit = (n: number) => Math.min(MAX_PER_TOPIC, Math.max(1, Math.round(n)));

/** Checks the AI's reading of a task. Returns null if it cannot be used. */
export function checkRequest(answer: unknown): Request | null {
  const { mark, write, topics, perTopic, theme, why } = (answer ?? {}) as Record<string, unknown>;
  if (typeof mark !== "boolean" || typeof write !== "boolean" || !Array.isArray(topics)) return null;
  if (!topics.every((t) => TOPICS.includes(t as string)) || typeof why !== "string" || !why.trim()) return null;
  return complete({
    mark, write, topics: [...new Set(topics as string[])].slice(0, MAX_TOPICS),
    perTopic: limit(typeof perTopic === "number" && Number.isFinite(perTopic) ? perTopic : 3),
    theme: typeof theme === "string" && theme.trim() ? theme.trim().slice(0, 60) : null,
    why: why.trim().slice(0, 220),
  });
}

const TOPIC_WORDS: Record<string, RegExp> = {
  fractions: /\bfractions?\b/i, decimals: /\bdecimals?\b/i, percentages: /\bpercent(age)?s?\b/i, ratios: /\bratios?\b/i,
  addition: /\b(add|adding|addition)\b/i, subtraction: /\b(subtract|subtracting|subtraction)\b/i,
  multiplication: /\b(multiply|multiplying|multiplication|times tables?)\b/i, division: /\b(divide|dividing|division)\b/i,
};

/** Looks for key words. Used when AI is not available. */
export function understandWithRules(task: string): Request {
  const topics = TOPICS.filter((topic) => TOPIC_WORDS[topic]?.test(task)).slice(0, MAX_TOPICS);
  const lesson = /\b(lesson|teach|re-teach|plan)\b/i.test(task);
  const mark = lesson || /\b(mark|grade|check|weak|results?)\b/i.test(task);
  const write = lesson || /\b(questions?|practice|worksheet|problems?|sums?)\b/i.test(task);
  const total = Number(task.match(/(?<!class )\b(\d+)\s+(?:[a-z]+\s+){0,4}(?:questions?|problems?|sums?)\b/i)?.[1] ?? 0);
  const theme = task.match(/\babout\s+([a-z ]+?)(?:\s+for\b|[.,]|$)/i)?.[1]?.trim() ?? null;
  return complete({
    mark, write, topics,
    perTopic: limit(total > 0 ? total / Math.max(1, topics.length || 2) : 3),
    theme: theme && !TOPICS.some((topic) => TOPIC_WORDS[topic]?.test(theme)) ? theme : null,
    why: "Matched the key words in the task",
  });
}

/** Without named topics, the quiz has to be marked first to find the weak ones. */
function complete(request: Request): Request {
  return request.write && request.topics.length === 0 ? { ...request, mark: true } : request;
}
