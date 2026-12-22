import {
  afterNextRender,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  Signal,
  signal,
  untracked,
} from '@angular/core';

import type { IonContent } from '@ionic/angular';

import { Brew } from '../../../classes/brew/brew';
import { revealCard } from '../../../components/ui/list-row/reveal-card';
import type { VirtualListComponent } from '../../../components/virtual-list/virtual-list.component';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { brewCardsShownWith } from '../../../pipes/brew/brewOfRow';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { BrewRow } from '../../../stores/brews/brew-list-view-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { BrewMenu } from '../brew-menu';

/** The height of a closed card in each view, before it is measured (390 pt). */
const BREW_CARD_ESTIMATE: Readonly<Record<CardLevel, number>> = {
  compact: 100,
  standard: 200,
  detailed: 300,
};

/** The heights of the heads of a state, a day and a month, and of the other rows. */
const STATE_HEAD_ESTIMATE = 52;
const DAY_HEAD_ESTIMATE = 43;
const MONTH_HEAD_ESTIMATE = 46;
const ROW_ESTIMATE = 56;

/**
 * The brew cards of one list (`app-brew-card-row`): their view, the one
 * open card, the card whose sheet is open and what their buttons do. Every
 * list of brews shows and acts on its cards the same way. Create it in the
 * injection context of the page that holds `content` and `list`.
 */
export class BrewCards {
  private readonly menu = inject(BrewMenu);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly shownWith = brewCardsShownWith();
  /** The current day, for "Today" and "Yesterday" in the heads, as the cards read it. */
  public readonly today = inject(AppClock).today;
  /** The key of the open card. */
  public readonly open = signal<string | null>(null);
  /** The key of the card whose sheet is open. */
  public readonly menuFor = signal<string | null>(null);

  /** The height of a row before it is measured: a card by the view, with its heads. */
  public readonly estimate = computed(() => {
    const card = BREW_CARD_ESTIMATE[this.level()];
    return (row: BrewRow): number => {
      if (row.kind !== 'card') {
        return ROW_ESTIMATE;
      }
      const state = row.head ? STATE_HEAD_ESTIMATE : 0;
      const heads = row.heads;
      if (!heads) {
        return card + state;
      }
      const month = heads.month && !heads.month.first ? MONTH_HEAD_ESTIMATE : 0;
      return card + state + DAY_HEAD_ESTIMATE + month;
    };
  });

  public constructor(
    /** The view of the cards. */
    public readonly level: Signal<CardLevel>,
    private readonly content: Signal<IonContent | undefined>,
    list: Signal<Pick<VirtualListComponent<unknown>, 'measure'> | undefined>,
  ) {
    // All cards change their height with another view; the first view is
    // measured as the list renders, and a jump then would undo a restore.
    let measuredLevel = untracked(level);
    effect(() => {
      const shown = level();
      if (shown !== measuredLevel) {
        measuredLevel = shown;
        untracked(() => list()?.measure());
      }
    });
  }

  /** Opens the card of `key`, which scrolls into view, or closes it. */
  public toggle(key: string): void {
    const opening = this.open() !== key;
    this.open.set(opening ? key : null);
    if (opening) {
      afterNextRender(
        () =>
          void revealCard(
            this.content(),
            this.host.nativeElement.querySelector(
              `[data-list-key="${CSS.escape(key)}"]`,
            ),
            !this.reducedMotion.on(),
          ),
        { injector: this.injector },
      );
    }
  }

  /** A button of an opened card, its heart, or an entry of its sheet. */
  public async act(brew: Brew, role: string | undefined): Promise<void> {
    if (role) {
      await this.menu.run(brew, role as BREW_ACTION);
    }
  }

  /** "…" of a card or a long press on it: its sheet "More actions". */
  public async more(brew: Brew, key: string): Promise<void> {
    this.menuFor.set(key);
    let role: string | undefined;
    try {
      role = await this.menu.pick(brew);
    } finally {
      this.menuFor.set(null);
    }
    await this.act(brew, role);
  }
}
