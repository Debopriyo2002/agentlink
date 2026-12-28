// Checks that your Gemini key works: npm run check-ai
import { loadBrain } from "./shared";

const brain = loadBrain();
if (!brain) {
  console.log("Copy .env.example to .env and put your key after GEMINI_API_KEY=");
  process.exitCode = 1;
} else {
  try {
    const { answer, model } = await brain({ persona: "You are a calculator.", question: 'What is 2 + 2? Answer as {"sum": number}' }, new AbortController().signal);
    console.log(`Working. ${model} answered ${JSON.stringify(answer)}`);
  } catch (error) {
    console.log(`Not working: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
