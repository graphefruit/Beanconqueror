import type { Signal } from '@angular/core';

/** A bean that is in the brew, above those that can be added to it. */
export interface BlendBean {
  readonly name: string;
  readonly photo?: string;
  /** The roast degree from 1 to 5, 0 where nobody has set it. */
  readonly roast: number;
  /** Each a line: "Dose 12 g", and what is left of its bag. */
  readonly facts: readonly string[];
}

/** The chooser stays open then, and each tap adds a bean to these. */
export interface Blend {
  readonly beans: Signal<readonly BlendBean[]>;
  /** The uuids of them. */
  readonly inBrew: Signal<readonly string[]>;
  readonly add: (uuid: string) => void;
  readonly remove: (at: number) => void;
}

/** The chooser closes with such a key as another bean is to take the place of one. */
const SWAP = 'swap-';

export const swapKey = (at: number): string => `${SWAP}${at}`;

/** The place that is asked for, from 0 on; undefined for any other key. */
export function swapAt(pressed: string | undefined): number | undefined {
  return pressed?.startsWith(SWAP)
    ? Number(pressed.slice(SWAP.length))
    : undefined;
}
