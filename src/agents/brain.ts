// A brain answers a question with JSON. The agent checks the answer before using it.
export type Prompt = { persona: string; question: string };
export type Brain = (prompt: Prompt, signal: AbortSignal) => Promise<{ answer: unknown; model: string }>;

export type Decision<T> = { value: T; decidedBy: string };

export class StoppedError extends Error {}

/** Asks the AI. If there is no AI, it fails, or its answer is not usable, fixed rules decide instead. */
export async function decide<T>(
  brain: Brain | null,
  prompt: Prompt,
  check: (answer: unknown) => T | null,
  rules: () => T,
  signal: AbortSignal,
): Promise<Decision<T>> {
  if (signal.aborted) throw new StoppedError("Stopped by a person");
  if (!brain) return { value: rules(), decidedBy: "rules" };
  let problem = "unusable AI answer";
  try {
    const { answer, model } = await brain(prompt, signal);
    const value = check(answer);
    if (value !== null) return { value, decidedBy: model };
  } catch (error) {
    problem = error instanceof Error ? error.message : "AI failed";
  }
  if (signal.aborted) throw new StoppedError("Stopped by a person");
  return { value: rules(), decidedBy: `rules (${problem})` };
}
