// The real task, part 1: marking a class's messy quiz answers. All data is made up.
export type Question = { id: string; topic: string; text: string; answer: number };
export type Sheet = { id: string; answers: string[] };
/** true = right, false = wrong, null = could not be read, so a teacher should look. */
export type Mark = boolean | null;
export type Marks = Record<string, Mark[]>;
export type GradeInput = { questions: Question[]; sheets: Sheet[] };

export const QUESTIONS: Question[] = [
  { id: "Q1", topic: "fractions", text: "1/2 + 1/4", answer: 0.75 },
  { id: "Q2", topic: "fractions", text: "2/3 of 18", answer: 12 },
  { id: "Q3", topic: "decimals", text: "0.6 x 0.5", answer: 0.3 },
  { id: "Q4", topic: "decimals", text: "3.2 - 1.75", answer: 1.45 },
  { id: "Q5", topic: "percentages", text: "25% of 80", answer: 20 },
  { id: "Q6", topic: "percentages", text: "A 200 rupee book has 15% off. What do you pay?", answer: 170 },
  { id: "Q7", topic: "ratios", text: "Share 60 in the ratio 2:3. What is the larger part?", answer: 36 },
  { id: "Q8", topic: "ratios", text: "4 pens cost 28 rupees. What do 7 pens cost?", answer: 49 },
];

const CLASS_ANSWERS = [
  ["3/4", "12", "0.3", "1.45", "20", "170", "36", "49"],
  ["0.75", "12", "0.30", "1.45", "20", "185", "24", "49"],
  ["2/6", "12", "3", "1.55", "25", "185", "30", "196"],
  ["three quarters", "12", "0.3", "1.45", "20", "30", "36", "forty nine"],
  ["3/4", "6", ".3", "1.45", "3.2", "Rs 170", "24", "31"],
  ["6/8", "12", "0.3", "1.45", "20", "185", "40", "49"],
  ["75%", "twelve", "0.3", "2.55", "20", "30", "24", "42"],
  ["1/6", "12", "0.3", "1.45", "2000", "Rs 185", "20", "49"],
  ["3/4", "12", "3.0", "1.45", "20", "170", "24", "31"],
  ["0.75", "9", "0.3", "1.5", "55", "215", "36", "49"],
  ["3/4", "12", "0.3", "1.45", "20", "one hundred seventy", "24", "35"],
  ["3/4", "12", "0.3", "1.45", "25", "185", "12", "49"],
];
export const CLASS_SHEETS: Sheet[] = CLASS_ANSWERS.map((answers, i) => ({ id: `student-${i + 1}`, answers }));

const HIDDEN_SHEETS = 3;

/** Reads plain numbers, fractions, mixed numbers and percentages. Returns null for anything else. */
export function readNumber(text: string): number | null {
  const clean = text.trim().toLowerCase().replace(/^(=|rs\.?|₹)\s*/, "").replace(/\s*rupees$/, "");
  const fraction = clean.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (fraction) return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  const plain = clean.match(/^(-?\d*\.?\d+)\s*(%?)$/);
  return plain ? Number(plain[1]) / (plain[2] ? 100 : 1) : null;
}

export function isRight(value: number | null, question: Question): Mark {
  return value === null ? null : Math.abs(value - question.answer) < 1e-9;
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** Makes a new sheet with three wrong answers, so Mira already knows the correct marks. */
function makeKnownSheet(): { answers: string[]; marks: boolean[] } {
  const wrong = new Set(shuffle(QUESTIONS.map((_, i) => i)).slice(0, 3));
  const marks = QUESTIONS.map((_, i) => !wrong.has(i));
  const answers = QUESTIONS.map((q, i) => String(marks[i] ? q.answer : Number((q.answer * 2 + 1).toFixed(2))));
  return { answers, marks };
}

export type HiddenCheck = { input: GradeInput; known: Marks; realIds: Map<string, string> };

/**
 * Hides already-marked sheets among the real ones and gives every sheet a new number.
 * The grader cannot tell which sheets are being used to check it.
 */
export function hideKnownSheets(real: Sheet[], count = HIDDEN_SHEETS): HiddenCheck {
  const known: Marks = {};
  const realIds = new Map<string, string>();
  const mixed = shuffle([
    ...real.map((sheet) => ({ answers: sheet.answers, realId: sheet.id, marks: null })),
    ...Array.from({ length: count }, () => ({ ...makeKnownSheet(), realId: null })),
  ]);
  const sheets = mixed.map((sheet, i) => {
    const id = `S${String(i + 1).padStart(2, "0")}`;
    if (sheet.realId) realIds.set(id, sheet.realId);
    if (sheet.marks) known[id] = sheet.marks;
    return { id, answers: sheet.answers };
  });
  return { input: { questions: QUESTIONS, sheets }, known, realIds };
}

/** Returns what is wrong with a grader's work, or null if it passes. */
export function findBadMarks(output: unknown, { input, known }: HiddenCheck): string | null {
  const marks = output as Marks;
  const complete = input.sheets.every((s) => marks?.[s.id]?.length === input.questions.length);
  if (!complete) return "Some sheets were not marked";
  const wrong = Object.entries(known).filter(([id, right]) => right.some((mark, i) => marks[id]?.[i] !== mark));
  return wrong.length > 0 ? `${wrong.length} of ${Object.keys(known).length} hidden sheets were marked wrongly` : null;
}

export type TopicResult = { topic: string; right: number; wrong: number; unread: number };

/** Weakest topic first. Hidden sheets are left out. */
export function topicResults(marks: Marks, { realIds }: HiddenCheck): TopicResult[] {
  const topics = [...new Set(QUESTIONS.map((q) => q.topic))];
  return topics
    .map((topic) => {
      const all = [...realIds.keys()].flatMap((id) => (marks[id] ?? []).filter((_, i) => QUESTIONS[i]?.topic === topic));
      const count = (value: Mark) => all.filter((m) => m === value).length;
      return { topic, right: count(true), wrong: count(false), unread: count(null) };
    })
    .sort((a, b) => a.right / (a.right + a.wrong) - b.right / (b.right + b.wrong));
}
