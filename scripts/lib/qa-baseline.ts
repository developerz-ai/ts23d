// The QA ratchet's list (scripts/lib/qa-ratchet.ts): findings of `connections-far` and `inside-out`
// on assets that shipped before those gates (2026-12-22), with what their owner should do next.
// Every one of them is mended: it is empty and stays so (qa-ratchet.test.ts).

export interface QaException {
  readonly code: string;
  /** The part the finding names. */
  readonly part: string;
  /** The recommendation: what to change, or why it may stay. */
  readonly next: string;
}

/** Per asset. */
export type QaBaseline = Readonly<Record<string, readonly QaException[]>>;

export const QA_BASELINE: QaBaseline = {};
