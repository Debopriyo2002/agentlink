// Three agents complete the real task: npm run team
// Or your own: npm run team -- "Make 4 fraction questions about cricket"
import { createCommunity, runTrials } from "../src/agents/community";
import { EXAMPLE_TASK } from "../src/agents/lead";
import { loadBrain, printLive, printTrust } from "./shared";

const community = createCommunity(loadBrain());
await runTrials(community);
printLive(community);
const plan = await community.lead.doTask(process.argv.slice(2).join(" ") || EXAMPLE_TASK);

console.log(`\nFINISHED TASK by ${plan.team.join(", ")}\n`);
for (const r of plan.results) console.log(`  ${r.topic.padEnd(13)}${r.right} right, ${r.wrong} wrong, ${r.unread} for the teacher to read`);
console.log(`\n${plan.note}  (written by ${plan.noteBy})\n`);
plan.questions.forEach((q, i) => console.log(`  ${i + 1}. [${q.topic}] ${q.question}  Answer: ${q.answer}`));
if (plan.warning) console.log(`\n  ${plan.warning}`);
printTrust(community);
