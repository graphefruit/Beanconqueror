/** The brews of a shared accessory, as deleting it treats them apart. */
export interface AccessoryBrews {
  /** Name the accessory themselves and lose it. */
  readonly named: number;
  /** Made with a tool it stands for; they keep that tool. */
  readonly taken: number;
}

/**
 * The text of the question before deleting an accessory with brews, when it
 * stands for tools of methods: the count on its card is then the sum of two,
 * and only the brews of the first change. Undefined when no brew was made
 * with such a tool; the text with the one count says it all then.
 */
export function takenDeleteText({ named, taken }: AccessoryBrews):
  | {
      readonly key: string;
      readonly params: { readonly count: number; readonly taken: number };
    }
  | undefined {
  if (taken === 0) {
    return undefined;
  }
  return {
    key:
      named > 0
        ? 'ACCESSORY.DELETE_SHEET_TEXT_TAKEN'
        : 'ACCESSORY.DELETE_SHEET_TEXT_ONLY_TAKEN',
    params: { count: named, taken },
  };
}
