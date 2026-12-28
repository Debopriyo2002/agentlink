// The browser asks this route to think, so the Gemini key never leaves the server.
import { geminiBrain } from "@/src/agents/gemini";

export const maxDuration = 60;

const MAX_LENGTH = 6000;
const MAX_PER_MINUTE = 60;
// Counted per server instance, so this slows misuse down but does not fully prevent it.
let windowStart = 0;
let used = 0;

const problem = (error: string, status: number) => Response.json({ error }, { status });

export function GET() {
  return Response.json({ ai: Boolean(process.env.GEMINI_API_KEY?.trim()) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return problem("AI is not set up", 503);

  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) {
    return problem("Only this website can use this", 403);
  }

  const body = (await request.json().catch(() => null)) as { persona?: unknown; question?: unknown } | null;
  if (typeof body?.persona !== "string" || typeof body.question !== "string") return problem("Bad request", 400);
  if (body.persona.length + body.question.length > MAX_LENGTH) return problem("Question is too long", 413);

  if (Date.now() - windowStart > 60_000) { windowStart = Date.now(); used = 0; }
  if (++used > MAX_PER_MINUTE) return problem("AI limit reached", 429);

  try {
    const think = geminiBrain(key, process.env.GEMINI_MODELS || undefined);
    return Response.json(await think({ persona: body.persona, question: body.question }, request.signal));
  } catch (error) {
    return problem(error instanceof Error ? error.message : "AI failed", 502);
  }
}
