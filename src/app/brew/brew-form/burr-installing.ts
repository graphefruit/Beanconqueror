import {
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { UIToast } from '../../../services/uiToast';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import {
  activeBurrs,
  burrOfBrew,
  installedBurr,
} from '../../../stores/mills/burr-rules';
import { MillCommands } from '../../../stores/mills/mill-commands';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { formFoot } from './form-foot';

/** The key of its messages. */
export const BURR_OFFER = 'burr-offer';

/** Burrs that the brew has and that could be installed. */
interface BurrOffer {
  readonly mill: string;
  readonly burr: string;
  readonly name: string;
  /** Those that are in the grinder. */
  readonly before: string;
}

/**
 * Other burrs count for the brew alone that they were chosen for. This offers to install them,
 * which changes the grinder. As long as they are what was chosen last, "Undo" of that choice
 * brings back both.
 */
@Injectable()
export class BurrInstalling {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly until = inject(DestroyRef);
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly session = inject(BREW_SESSION);
  private readonly mills = inject(MillCommands);
  private readonly toasts = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly text = appText();

  /** What was installed from here, and the choice that it came with. */
  private readonly done = signal<
    { readonly offer: BurrOffer; readonly with: object | undefined } | undefined
  >(undefined);

  /** Undefined where the burrs of the brew are in the grinder, or it is no new brew. */
  public readonly offer = computed((): BurrOffer | undefined => {
    const { draft, stored } = this.brew.entry();
    const mill = this.facts.mill();
    if (!mill || stored || isUnderWay(this.session.state())) {
      return undefined;
    }
    const burr = burrOfBrew(mill, draft.values);
    const before = installedBurr(mill)?.config.uuid;
    const isOther =
      burr !== undefined &&
      before !== undefined &&
      burr.config.uuid !== before &&
      burr.archived !== true &&
      activeBurrs(mill).length >= 2;
    return isOther
      ? {
          mill: mill.config.uuid,
          burr: burr.config.uuid,
          name: burr.name?.trim() || this.text('MILL_BURR_UNNAMED'),
          before,
        }
      : undefined;
  });

  /** The name of the burrs that were installed with the last choice; '' for none. */
  public readonly installed = computed(() => {
    const done = this.done();
    return done && done.with === this.lastChoice() ? done.offer.name : '';
  });

  constructor() {
    effect(() => {
      if (isUnderWay(this.session.state())) {
        untracked(() => this.toasts.closeToast(BURR_OFFER));
      }
    });
  }

  /** Says of burrs that were just chosen that they count for this brew alone. */
  public async tell(): Promise<void> {
    const offer = this.offer();
    if (!offer) {
      this.toasts.closeToast(BURR_OFFER);
      return;
    }
    const isWanted = await this.toasts.showActionToast(
      this.text('BREW_BURR.ONLY_THIS', { burr: offer.name }),
      'BREW_BURR.INSTALL',
      {
        icon: 'information-circle-outline',
        key: BURR_OFFER,
        until: this.until,
        above: formFoot(this.page),
      },
    );
    // Something else can have been chosen while the message stood.
    if (isWanted && this.offer()?.burr === offer.burr) {
      await this.install();
    }
  }

  /** The message would lie over the list of the grinders, which offers the same. */
  public hush(): void {
    this.toasts.closeToast(BURR_OFFER);
  }

  public async install(): Promise<void> {
    const offer = this.offer();
    if (offer && (await this.mills.installBurr(offer.mill, offer.burr))) {
      this.done.set({ offer, with: this.lastChoice() });
      this.toasts.closeToast(BURR_OFFER);
      this.announcer.announce(
        this.text('MILL_BURR_NOW_INSTALLED', { name: offer.name }),
      );
    }
  }

  /** To be asked before the last choice is taken back; the burrs before go back in with it. */
  public takeBack(): void {
    const done = this.done();
    this.toasts.closeToast(BURR_OFFER);
    if (this.installed() && done) {
      this.done.set(undefined);
      void this.mills.installBurr(done.offer.mill, done.offer.before);
    }
  }

  /** What it found stays the same object, whatever is typed since. */
  private lastChoice(): object | undefined {
    return this.brew.entry().draft.change?.before;
  }
}
