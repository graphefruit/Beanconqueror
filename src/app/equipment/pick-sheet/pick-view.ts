import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import type { ListPicture } from '../../../stores/core/list-picture';

/** One of a list that a tap chooses. */
export interface PickRow {
  /** What the sheet answers with. */
  readonly key: string;
  readonly name: string;
  /** Left out for a row below the head of its block; 'none' for the row that chooses nothing. */
  readonly picture?: ListPicture | 'none';
  /** Each a line below the name. */
  readonly notes: readonly string[];
  /** A machine that is connected, led by a dot. */
  readonly live?: string;
  /** It is what is in the grinder now, said by a sign and this word. */
  readonly mark?: string;
  /** At the end: "last", below that a value or none, and a quiet line such as a speed. */
  readonly end?: {
    readonly label?: string;
    readonly value?: ValueFigure;
    readonly note?: string;
  };
  /** Its name for a screen reader, where what is shown leaves a unit to be guessed. */
  readonly said?: string;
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
  /** Those that were used last with the method of the brew, above all others. */
  readonly recent?: readonly PickBlock[];
  readonly blocks: readonly PickBlock[];
  /** What takes none of them, the last of the blocks whatever is searched. */
  readonly none?: PickBlock;
  /** From the archive, folded away below the others. */
  readonly archive: readonly PickBlock[];
  /** A sentence below all of them. */
  readonly foot?: string;
  /** Something that can be done with what is chosen: "Install Nitro Blade". */
  readonly act?: string;
  /** Its name for a screen reader, which begins with that text. */
  readonly actSaid?: string;
  /** "New grinder". */
  readonly add: string;
  /** What its search is called. */
  readonly search: string;
  /** What it says where nothing is found. */
  readonly nothing?: (query: string) => string;
}
