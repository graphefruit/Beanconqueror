import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import type { ListPicture } from '../../../stores/core/list-picture';

/** One of a list that a tap chooses. */
export interface PickRow {
  /** What the sheet answers with. */
  readonly key: string;
  readonly name: string;
  /** Left out for a row below the head of its block. */
  readonly picture?: ListPicture;
  /** Each a line below the name. */
  readonly notes: readonly string[];
  /** A machine that is connected, led by a dot. */
  readonly live?: string;
  /** It is what is in the grinder now, said by a sign and this word. */
  readonly mark?: string;
  /** At the end: "last", and below that a value or none. */
  readonly end?: { readonly label: string; readonly value?: ValueFigure };
}

/** A row alone, or several that belong to one thing, which cannot be chosen itself. */
export interface PickBlock {
  readonly head?: {
    readonly name: string;
    readonly note: string;
    readonly picture: ListPicture;
  };
  readonly rows: readonly PickRow[];
}

export interface PickView {
  readonly title: string;
  readonly blocks: readonly PickBlock[];
  /** From the archive, folded away below the others. */
  readonly archive: readonly PickBlock[];
  /** A sentence below all of them. */
  readonly foot?: string;
  /** Something that can be done with what is chosen: "Install Nitro Blade". */
  readonly act?: string;
  /** "New grinder". */
  readonly add: string;
  /** What its search is called. */
  readonly search: string;
}
