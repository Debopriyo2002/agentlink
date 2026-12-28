// Talks to Google Gemini. Runs only where the key is safe: a terminal or a server, never the browser.
import type { Brain } from "./brain";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODELS = "gemini-3.1-flash-lite,gemini-3.5-flash-lite";
const TIMEOUT_MS = 12_000;

export function geminiBrain(apiKey: string, models = DEFAULT_MODELS): Brain {
  return async ({ persona, question }, signal) => {
    let problem = "no model set";
    for (const model of models.split(",").map((m) => m.trim()).filter(Boolean)) {
      try {
        const response = await fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: persona }] },
            contents: [{ role: "user", parts: [{ text: `${question}\n\nReply with JSON only.` }] }],
          }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
        if (!response.ok) {
          problem = response.status === 429 ? "AI limit reached" : `AI error ${response.status}`;
          continue; // try the next model
        }
        return { answer: parseJson(await response.json()), model };
      } catch (error) {
        if (signal.aborted) throw error;
        problem = error instanceof SyntaxError ? "AI reply was not JSON" : "AI could not be reached";
      }
    }
    throw new Error(problem);
  };
}

function parseJson(reply: unknown): unknown {
  const parts = (reply as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates?.[0]?.content?.parts;
  const text = (parts ?? []).map((p) => p.text ?? "").join("");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}
