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
  /** The brew that they are of. */
  private of: string | undefined;
  /** A number for each bean, which stays when another one comes or goes. */
  private readonly numbers = new Map<string, number>();

  constructor() {
    // A scale that is gone may have tared itself when it comes back.
    inject(BREW_SESSION)
      .readings.changes$.pipe(takeUntilDestroyed())
      .subscribe(({ onScale = 0 }) =>
        this.change((takes) => scaleReading(takes, onScale)),
      );
  }

  /** Takes what came since the bean before. A single bean gets all that lies there. */
  public take(
    key: BeanPartWeight,
    bean: string,
    isAlone: boolean,
    onScale: number,
  ): ScaleTake {
    const { uuid } = this.brew.entry();
    if (this.of !== uuid) {
      this.of = uuid;
      this.takes = NONE;
      this.numbers.clear();
    }
    const before = isAlone ? NO_SCALE_TAKES : this.takes[key];
    const take = scaleTake(before, this.numberOf(bean), onScale);
    this.takes = { ...this.takes, [key]: take.takes };
    return take;
  }

  private numberOf(bean: string): number {
    const number = this.numbers.get(bean) ?? this.numbers.size;
    this.numbers.set(bean, number);
    return number;
  }

  private change(change: (takes: ScaleTakes) => ScaleTakes): void {
    this.takes = {
      grind_weight: change(this.takes.grind_weight),
      bean_weight_in: change(this.takes.bean_weight_in),
    };
  }
}
