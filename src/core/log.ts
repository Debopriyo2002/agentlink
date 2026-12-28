// Activity log: each entry includes the hash of the one before it.
// Editing or removing an old entry breaks every hash after it.
// Limit: cutting entries off the end is not detected, because nothing comes after them.
import { hash } from "./identity";
import type { LogEntry } from "./types";

const START = "start";

export class ActivityLog {
  private readonly list: LogEntry[] = [];
  constructor(private readonly now: () => number = Date.now) {}

  add(entry: Omit<LogEntry, "number" | "time" | "previousHash" | "hash">): LogEntry {
    const linked = {
      ...entry,
      number: this.list.length + 1,
      time: this.now(),
      previousHash: this.list.at(-1)?.hash ?? START,
    };
    const saved = { ...linked, hash: hash(linked) };
    this.list.push(saved);
    return saved;
  }

  /** A copy, so callers cannot edit the real log. */
  entries(): LogEntry[] {
    return structuredClone(this.list);
  }
}

/** Returns the number of the first broken entry, or null if the log is intact. */
export function findTampering(entries: LogEntry[]): number | null {
  let previousHash = START;
  for (const [index, entry] of entries.entries()) {
    const { hash: savedHash, ...rest } = entry;
    if (entry.number !== index + 1 || entry.previousHash !== previousHash || hash(rest) !== savedHash) {
      return index + 1;
    }
    previousHash = savedHash;
  }
  return null;
}
