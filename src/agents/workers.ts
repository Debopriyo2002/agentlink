// How the working agents do their jobs.
import type { Work } from "./agent";
import { isRight, readNumber, type GradeInput, type Marks } from "../task/quiz";
import { findBadQuestions, questionsFromTemplates, type PracticeQuestion, type WriteInput } from "../task/questions";

/** Marks with code. Uses AI only to read answers written in words, such as "three quarters". */
export const gradeCarefully: Work = async (raw, agent, brain) => {
  const { questions, sheets } = raw as GradeInput;
  const unclear = [...new Set(sheets.flatMap((s) => s.answers).filter((text) => readNumber(text) === null))];
  const readings = new Map<string, number | null>(unclear.map((text) => [text, null]));
  let decidedBy = "rules";
  if (unclear.length > 0) {
    // The correct answers are not shown to the AI, so it cannot be tempted to guess in the student's favour.
    const decision = await agent.choose(
      `Students wrote these answers: ${JSON.stringify(unclear)}\nGive the number each one means, or null if unsure, in the same order.\n` +
        `Answer as {"numbers": [...]}`,
      (answer) => {
        const numbers = (answer as { numbers?: unknown } | null)?.numbers;
        const usable = Array.isArray(numbers) && numbers.length === unclear.length &&
          numbers.every((n) => n === null || (typeof n === "number" && Number.isFinite(n)));
        return usable ? (numbers as (number | null)[]) : null;
      },
      () => unclear.map(() => null),
      brain,
    );
    unclear.forEach((text, i) => readings.set(text, decision.value[i] ?? null));
    decidedBy = decision.decidedBy;
  }
  const marks: Marks = {};
  for (const sheet of sheets) {
    marks[sheet.id] = questions.map((q, i) => {
      const text = sheet.answers[i] ?? "";
      return isRight(readNumber(text) ?? readings.get(text) ?? null, q);
    });
  }
  return { value: marks, decidedBy };
};

/** Marks plain numbers only and leaves everything else for a teacher. */
export const gradeQuickly: Work = (raw, agent) => gradeCarefully(raw, agent, null);

/** Writes questions with AI, checks its own answers, and uses simple templates if they are wrong. */
export const writeQuestions: Work = (raw, agent, brain) => {
  const input = raw as WriteInput;
  return agent.choose<PracticeQuestion[]>(
    `Write exactly ${input.perTopic} short maths word problems for ${input.level ?? "12-year-olds"} on each of these topics: ${input.topics.join(", ")}.\n` +
      (input.theme ? `Set them in this theme: ${JSON.stringify(input.theme)}.\n` : "") +
      `"working" is the sum that gives the answer, using only numbers, + - * / and brackets. Write 15% of 200 as 15/100*200.\n` +
      `Every number in the question must also be in the working. Write small counts that aren't needed as words.\n` +
      `Answer as {"questions": [{"topic": "one of the topics", "question": "...", "working": "...", "answer": number}]}`,
    (answer) => {
      const list = (answer as { questions?: unknown } | null)?.questions;
      return findBadQuestions(list, input) === null ? (list as PracticeQuestion[]) : null;
    },
    () => questionsFromTemplates(input),
    brain,
  );
};
