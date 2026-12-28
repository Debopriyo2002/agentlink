// Sign-up answers, and the AI each person is given because of them.
import type { Profile } from "./agent";
import { GRADING, WRITING } from "./lead";

export type Goal = "lessons" | "questions" | "marking";
export type Style = "fit" | "trust" | "newcomers";
export type Account = { name: string; goal: Goal; level: string; style: Style };

export const LEVELS = ["Class 5", "Class 6", "Class 7", "Class 8"];
export const STYLES: Record<Style, { label: string; about: string }> = {
  fit: { label: "The best fit for each job", about: "Careful: prefers the partner whose strengths fit the job over the fastest one." },
  trust: { label: "The most trusted agent", about: "Cautious: prefers the partner with the highest trust and most checked work." },
  newcomers: { label: "New agents who qualify", about: "Open-minded: likes to give agents with fewer finished jobs a chance." },
};
export const GOALS: Record<Goal, { label: string; agent: string; title: string; about: string; skill: string; examples: string[] }> = {
  lessons: {
    label: "Plan lessons from quiz results", agent: "Mira", title: "lesson planner", about: "Plans lessons for a teacher.", skill: "plan lessons",
    examples: ["Mark the class quiz and plan the next lesson with practice questions", "Plan a lesson on ratios and percentages"],
  },
  questions: {
    label: "Make practice questions", agent: "Piya", title: "question maker", about: "Puts together practice questions for a teacher.", skill: "plan question sets",
    examples: ["Make 4 fraction questions about cricket", "Make 6 practice questions on decimals and division"],
  },
  marking: {
    label: "Mark answers and find weak topics", agent: "Nilo", title: "marking assistant", about: "Gets quizzes marked and finds what a class struggles with.", skill: "find weak topics",
    examples: ["Mark the class quiz and find the weak topics", "Mark the quiz and make questions on the weak topics"],
  },
};

export function assignAgent({ name, goal, style }: Account): Profile {
  const { agent, about, skill } = GOALS[goal];
  return {
    name: agent, ownerName: name, about: `${about} ${STYLES[style].about}`,
    skills: [skill], permissions: [GRADING.permission, WRITING.permission],
  };
}

export const DEMO_ACCOUNT: Account = { name: "Asha Rao", goal: "lessons", level: "Class 7", style: "fit" };
