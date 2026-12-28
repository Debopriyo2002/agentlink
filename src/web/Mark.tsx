/** The pen mark shown when something is accepted or rejected. The word beside it says the same thing. */
export function Mark({ good }: { good: boolean }) {
  return (
    <svg className={`mark ${good ? "good" : "bad"}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={good ? "M4 13.5 C6 15 8 18 9.5 20 C12 13 16 7 21 3.5" : "M5 4.5 C10 9 15 15 19.5 20 M19 4 C14 9 9 14.5 4.5 19.5"} />
    </svg>
  );
}
