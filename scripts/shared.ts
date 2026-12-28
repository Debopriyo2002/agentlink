import { geminiBrain } from "../src/agents/gemini";
import type { Community } from "../src/agents/community";
import { findTampering } from "../src/core/log";

/** Reads the key from .env, if there is one. */
export function loadBrain() {
  try { process.loadEnvFile(".env"); } catch { /* no .env file, which is fine */ }
  const key = process.env.GEMINI_API_KEY?.trim();
  console.log(key ? "\nAI: Gemini\n" : "\nAI: off (no GEMINI_API_KEY in .env), so fixed rules decide\n");
  return key ? geminiBrain(key, process.env.GEMINI_MODELS || undefined) : null;
}

/** Prints each log entry as it happens. */
export function printLive({ network }: Community, skipPractice = true): void {
  let printed = skipPractice ? network.entries().length : 0;
  network.watch(() => {
    const names = new Map(network.agents().map((a) => [a.id, a.name]));
    for (const e of network.entries().slice(printed)) {
      const by = e.details.decidedBy ? `  (decided by ${e.details.decidedBy})` : "";
      console.log(`${(names.get(e.who) ?? e.who).slice(0, 14).padEnd(15)}${e.did}  [${e.result}]\n${" ".repeat(15)}${e.why}${by}`);
      printed = e.number;
    }
  });
}

export function printTrust({ network }: Community): void {
  console.log("\nTrust");
  for (const a of network.agents()) {
    const names = a.connections.map((id) => network.agents().find((b) => b.id === id)?.name).join(", ");
    console.log(`  ${a.name.padEnd(10)}${String(Math.round(a.trust * 100)).padStart(4)}  ${a.status}${names ? `, connected with ${names}` : ""}`);
  }
  console.log(`\nLog intact: ${findTampering(network.entries()) === null}\n`);
}
