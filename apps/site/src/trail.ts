// Where each history entry was left, so Back and Forward show it as it was. A click notes it in the
// entry's own state, which survives a reload. Back and Forward switch entries before they say so,
// too late for that: those places are kept here, by the number every entry's state carries.
// Pure: main.ts owns `history`.

export interface Left {
  readonly y: number;
  /** The gallery card that had the focus. */
  readonly card: string | null;
}

/** What `history.state` holds. */
export interface Mark extends Partial<Left> {
  readonly entry: number;
}

export class Trail {
  private readonly places = new Map<number, Left>();
  private entry: number;

  /** `state` is the entry the document was loaded on; its neighbours are numbered from there. */
  constructor(state: Mark | null) {
    this.entry = state?.entry ?? 0;
  }

  /** The state of the entry shown, as it is left now. */
  leave(left: Left): Mark {
    this.places.set(this.entry, left);
    return { entry: this.entry, ...left };
  }

  /** The state of a new entry after this one. The entries that were ahead are gone. */
  push(): Mark {
    this.entry++;
    this.places.delete(this.entry);
    return { entry: this.entry };
  }

  /**
   * The browser moved to an entry with `state`; `left` is how the last one looked. Returns the state
   * the entry should have: it has none after a click on an anchor, which `leave` was told of.
   */
  pop(state: Mark | null, left: Left): Mark {
    if (!state) return this.push();
    this.places.set(this.entry, left);
    this.entry = state.entry;
    return state;
  }

  /** Where the entry shown was left, or null when it is new. `state` is its own. */
  left(state: Mark | null): Left | null {
    const { y, card = null } = state ?? {};
    return this.places.get(this.entry) ?? (y === undefined ? null : { y, card });
  }
}
