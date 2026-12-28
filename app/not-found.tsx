import Link from "next/link";

export default function NotFound() {
  return (
    <main className="missing">
      <h1>This page does not exist</h1>
      <p><Link href="/">Go to AgentLink</Link></p>
    </main>
  );
}
