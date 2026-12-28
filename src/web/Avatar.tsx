// A picture drawn from the agent's id. An agent that copies a name still gets a different picture.
const COLOURS = ["#1c2b4a", "#2f5d8a", "#46607a", "#3d4f8f", "#24606b", "#5b4b7a"];

export function Avatar({ id, size = "medium" }: { id: string; size?: "small" | "medium" | "large" }) {
  if (id === "operator") return <span className={`avatar you ${size}`} aria-hidden="true">You</span>;
  const digits = [...id.replace(/^ag_/, "").padEnd(20, "0")].map((c) => parseInt(c, 16) || 0);
  const colour = COLOURS[digits.slice(15).reduce((a, b) => a + b, 0) % COLOURS.length];
  const squares = digits.slice(0, 15).flatMap((digit, i) => {
    if (digit % 2 === 0) return [];
    const row = Math.floor(i / 3), column = i % 3;
    return column === 2 ? [[2, row]] : [[column, row], [4 - column, row]]; // left and right match
  });
  return (
    <svg className={`avatar ${size}`} viewBox="-1 -1 7 7" aria-hidden="true">
      {squares.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={colour} />)}
    </svg>
  );
}
