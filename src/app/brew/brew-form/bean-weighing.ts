import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import type { BeanPartWeight } from '../../../stores/brews/brew-bean-form-rules';
import {
  NO_SCALE_TAKES,
  scaleReading,
  scaleTake,
  type ScaleTake,
  type ScaleTakes,
} from '../../../stores/brews/brew-bean-scale-rules';
import { BrewEntryState } from './brew-entry-state';
import { BREW_SESSION } from './brew-form-session';

type Takes = Readonly<Record<BeanPartWeight, ScaleTakes>>;

interface Placed {
  readonly bean: string;
  readonly number: number;
}

const NONE: Takes = {
  grind_weight: NO_SCALE_TAKES,
  bean_weight_in: NO_SCALE_TAKES,
};

/**
 * What each bean of a brew has got from the scale: beans are weighed one after the other in the
 * same cup, so a bean gets what came since the one before.
 */
@Injectable()
export class BeanWeighing {
  private readonly brew = inject(BrewEntryState);
  private takes = NONE;
  private count = 0;
  /** The brew that they are of. */
  private of: string | undefined;
  /** The beans as they stood at the last take, each with its number there. */
  private placed: readonly Placed[] = [];
  /** The number of each bean there ever was, for one that is brought back. */
  private readonly numbers = new Map<string, number>();

  constructor() {
    // A scale that is gone may have tared itself when it comes back.
    inject(BREW_SESSION)
      .readings.changes$.pipe(takeUntilDestroyed())
      .subscribe(({ onScale = 0 }) =>
        this.change((takes) => scaleReading(takes, onScale)),
      );
  }

  /** For the bean `at` of these: what came since the one before, or all of it for a single one. */
  public take(
    key: BeanPartWeight,
    beans: readonly string[],
    at: number,
    onScale: number,
  ): ScaleTake {
    const { uuid } = this.brew.entry();
    if (this.of !== uuid) {
      this.of = uuid;
      this.takes = NONE;
      this.placed = [];
      this.numbers.clear();
    }
    this.place(beans);
    const before = beans.length > 1 ? this.takes[key] : NO_SCALE_TAKES;
    const take = scaleTake(before, this.placed[at].number, onScale);
    this.takes = { ...this.takes, [key]: take.takes };
    return take;
  }

  /** A bean in the place of another one is weighed in its place, too: the grams there stay. */
  private place(beans: readonly string[]): void {
    const before = this.placed;
    this.placed = beans.map((bean, at) => {
      const gone = before[at]?.bean;
      const isSwapped = gone !== undefined && !beans.includes(gone);
      const number =
        before.find((one) => one.bean === bean)?.number ??
        (isSwapped ? before[at].number : undefined) ??
        this.numbers.get(bean) ??
        this.count++;
      this.numbers.set(bean, number);
      return { bean, number };
    });
  }

  private change(change: (takes: ScaleTakes) => ScaleTakes): void {
    this.takes = {
      grind_weight: change(this.takes.grind_weight),
      bean_weight_in: change(this.takes.bean_weight_in),
    };
  }
}
