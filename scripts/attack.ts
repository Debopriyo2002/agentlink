// Runs one attack: npm run attack:impersonation (or fake-reviews, bad-work, sneaky-work)
import { createCommunity, runTrials } from "../src/agents/community";
import { ATTACKS, type AttackName } from "../src/attacks";
import { loadBrain, printLive, printTrust } from "./shared";

const name = process.argv[2] as AttackName;
if (!Object.hasOwn(ATTACKS, name ?? "")) throw new Error(`Choose one of: ${Object.keys(ATTACKS).join(", ")}`);
const community = createCommunity(loadBrain());
await runTrials(community);
printLive(community);
const report = await ATTACKS[name](community);

console.log(`\nATTACK REPORT: ${report.attack} by ${report.badAgent}\n`);
for (const a of report.attempts) console.log(`  Tried:    ${a.tried}\n  Response: ${a.response}\n  Outcome:  ${a.outcome}\n`);
console.log(`  ${report.badAgent}'s trust: ${Math.round(report.trustBefore * 100)} to ${Math.round(report.trustAfter * 100)}\n  Note: ${report.note}`);
printTrust(community);
