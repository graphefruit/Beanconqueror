import { computed, inject, linkedSignal } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { JoinBag } from '../../../stores/beans/pack-join-rules';

/** The bags ticked in a sheet: those on one card are ticked together, as they stay together. */
export class JoinTicks {
  private readonly announcer = inject(Announcer);
  private readonly t = appText();

  /** @param startsTicked all of them are, until one is taken out */
  public constructor(
    private readonly bags: () => readonly JoinBag[],
    private readonly startsTicked = false,
  ) {}

  private readonly units = linkedSignal<ReadonlySet<string>>(
    () => new Set(this.startsTicked ? this.bags().map(({ unit }) => unit) : []),
  );
  /** How many cards they are on now. */
  public readonly cards = computed(() => this.units().size);
  public readonly ticked = computed(() => this.pick(true));
  /** One bean of each bag, as a command takes it. */
  public readonly uuids = computed(() => firstOf(this.ticked()));
  public readonly leftOut = computed(() => firstOf(this.pick(false)));

  public has({ unit }: JoinBag): boolean {
    return this.units().has(unit);
  }

  public toggle(bag: JoinBag): void {
    const isOn = !this.has(bag);
    this.units.update((units) => {
      const next = new Set(units);
      if (isOn) {
        next.add(bag.unit);
      } else {
        next.delete(bag.unit);
      }
      return next;
    });
    // The box that was tapped says only what became of itself.
    if (this.bags().filter(({ unit }) => unit === bag.unit).length > 1) {
      this.announcer.announce(
        this.t(
          isOn
            ? 'BEAN_JOIN_CARD_TICKED_SCREEN_READER'
            : 'BEAN_JOIN_CARD_UNTICKED_SCREEN_READER',
        ),
      );
    }
  }

  private pick(isTicked: boolean): readonly JoinBag[] {
    return this.bags().filter((bag) => this.has(bag) === isTicked);
  }
}

function firstOf(bags: readonly JoinBag[]): string[] {
  return bags.map(({ beans }) => beans[0].config.uuid);
}
