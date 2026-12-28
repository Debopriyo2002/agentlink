// The real task, part 2: practice questions that can be checked by calculating the answer again.
import { shuffle } from "./quiz";

export type PracticeQuestion = { topic: string; question: string; working: string; answer: number };
export type WriteInput = { topics: string[]; perTopic: number; theme?: string; level?: string };

/** Calculates + - * / and brackets. Returns null for anything else. Never runs text as code. */
export function calculate(text: string): number | null {
  const parts = text.match(/\d+\.?\d*|[-+*/()]|\S/g) ?? [];
  let at = 0;
  const value = (): number => {
    if (parts[at] === "(") {
      at++;
      const inside = sum();
      if (parts[at++] !== ")") return NaN;
      return inside;
    }
    return /^\d/.test(parts[at] ?? "") ? Number(parts[at++]) : NaN;
  };
  const product = (): number => {
    let total = value();
    while (parts[at] === "*" || parts[at] === "/") total = parts[at++] === "*" ? total * value() : total / value();
    return total;
  };
  const sum = (): number => {
    let total = product();
    while (parts[at] === "+" || parts[at] === "-") total = parts[at++] === "+" ? total + product() : total - product();
    return total;
  };
  const result = sum();
  return at === parts.length && Number.isFinite(result) ? result : null;
}

const numbersIn = (text: string) => (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);

/** Returns what is wrong with a writer's work, or null if it passes. */
export function findBadQuestions(output: unknown, { topics, perTopic }: WriteInput): string | null {
  if (!Array.isArray(output)) return "No list of questions was returned";
  const list = output as PracticeQuestion[];
  for (const item of list) {
    if (typeof item?.question !== "string" || typeof item.working !== "string" || typeof item.answer !== "number") {
      return "A question is missing its text, working or answer";
    }
    const right = calculate(item.working);
    if (right === null || Math.abs(right - item.answer) > 0.005) return `Wrong answer for "${item.question}"`;
    const inWorking = numbersIn(item.working);
    if (!numbersIn(item.question).every((n) => inWorking.includes(n))) return `The working does not match "${item.question}"`;
  }
  if (new Set(list.map((q) => q.question)).size !== list.length) return "A question is repeated";
  const short = topics.find((topic) => list.filter((q) => q.topic === topic).length !== perTopic);
  return short || list.length !== topics.length * perTopic ? "The wrong number of questions was returned" : null;
}

const pick = (numbers: number[]) => shuffle(numbers)[0]!;
const twoNumbers = () => [pick([24, 36, 48, 60]), pick([3, 4, 6, 12])] as const;
// Each topic needs at least 5 different questions, because a task can ask for 5.
const TEMPLATES: Record<string, () => Omit<PracticeQuestion, "topic" | "answer">> = {
  fractions: () => { const n = pick([12, 20, 24, 28, 36, 40, 48]); return { question: `What is 3/4 of ${n}?`, working: `3/4*${n}` }; },
  decimals: () => { const n = pick([0.4, 0.6, 0.7, 1.2, 1.8, 2.5, 3.4]); return { question: `What is ${n} x 0.5?`, working: `${n}*0.5` }; },
  percentages: () => { const n = pick([40, 60, 120, 300]); const p = pick([10, 15, 30]); return { question: `What is ${p}% of ${n}?`, working: `${p}/100*${n}` }; },
  ratios: () => { const n = pick([20, 35, 45, 60, 75, 80, 95]); return { question: `Share ${n} in the ratio 1:4. What is the larger part?`, working: `${n}*4/(1+4)` }; },
  addition: () => { const n = pick([128, 245, 367, 489]), m = pick([56, 78, 94]); return { question: `What is ${n} + ${m}?`, working: `${n}+${m}` }; },
  subtraction: () => { const n = pick([302, 415, 520, 631]), m = pick([47, 86, 158]); return { question: `What is ${n} - ${m}?`, working: `${n}-${m}` }; },
  multiplication: () => { const [n, m] = twoNumbers(); return { question: `What is ${n} x ${m}?`, working: `${n}*${m}` }; },
  division: () => { const [n, m] = twoNumbers(); return { question: `Share ${n} equally among ${m}. How much does each get?`, working: `${n}/${m}` }; },
};

export const TOPICS = Object.keys(TEMPLATES);

/** Simple questions used when AI is not available. */
export function questionsFromTemplates({ topics, perTopic }: WriteInput): PracticeQuestion[] {
  return topics.flatMap((topic) => {
    const made = new Map<string, PracticeQuestion>();
    const template = TEMPLATES[topic];
    if (!template) throw new Error(`No template for "${topic}"`);
    while (made.size < perTopic) {
      const next = template();
      made.set(next.question, { topic, ...next, answer: Number((calculate(next.working) ?? 0).toFixed(4)) });
    }
    return [...made.values()];
  });
}
