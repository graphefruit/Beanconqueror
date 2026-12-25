import {
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  Injector,
  runInInjectionContext,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ModalController } from '@ionic/angular';

import type { BrewEvent } from '../../../brew-session/brew-session';
import { leaveField } from '../../../services/a11y/leave-field';
import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import type { SheetAsked, SheetModule } from '../sheets/sheet-opener';
import { BREW_SESSION } from './brew-form-session';
import { FormFocus } from './form-focus';
import type { BrewSheet } from './told';

/** Each sheet loads with its first tap and none with the form. */
const SHEETS: Readonly<Record<BrewSheet, () => Promise<SheetModule>>> = {
  bean: () => import('../sheets/bean'),
  anotherBean: () => import('../sheets/another-bean'),
  method: () => import('../sheets/method'),
  mill: () => import('../sheets/mill'),
  water: () => import('../sheets/water'),
  vessel: () => import('../sheets/vessel'),
  tools: () => import('../sheets/tools'),
  change: () => import('../sheets/change'),
  sources: () => import('../sheets/sources'),
  grindHistory: () => import('../sheets/grind-history'),
  grinderSetup: () => import('../sheets/grinder-setup'),
  fields: () => import('../sheets/fields'),
  machine: () => import('../sheets/machine'),
  import: () => import('../sheets/import-shot'),
  webhook: () => import('../sheets/webhook'),
  mark: () => import('../sheets/mark'),
  timeOfDay: () => import('../sheets/time-of-day'),
  amounts: () => import('../sheets/amounts'),
  brix: () => import('../sheets/brix'),
  extraction: () => import('../sheets/extraction'),
  devices: () => import('../sheets/devices'),
  connect: () => import('../sheets/connect'),
  reference: () => import('../sheets/reference'),
  graph: () => import('../sheets/graph'),
  view: () => import('../sheets/view'),
  menu: () => import('../sheets/menu'),
};

/**
 * The sheets and pages that open over the form of a brew, by their names. Each has a file of its
 * own that opens it and brings its answer into the brew, see SheetOpener. With the end of a brew
 * they all close, and what is typed in one by then counts.
 */
@Injectable()
export class BrewFormSheets {
  private readonly loader = inject(ScreenLoader);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = inject(BREW_SESSION);
  private readonly focus = inject(FormFocus);
  private readonly modals = inject(ModalController);
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** It loads: a second tap opens no second one. */
  private isLoading = false;
  /** How many are open: one can lead to another. */
  private openSheets = 0;

  constructor() {
    this.session.events$
      .pipe(takeUntilDestroyed())
      .subscribe((event) => void this.follow(event));
  }

  public async open(
    sheet: BrewSheet,
    asked: Omit<SheetAsked, 'above'> = {},
  ): Promise<void> {
    if (this.isLoading) {
      return;
    }
    const opener = this.focus.opener();
    this.isLoading = true;
    const loaded = await this.loader.load(SHEETS[sheet]);
    this.isLoading = false;
    if (!loaded || this.destroyRef.destroyed) {
      return;
    }
    const above = this.barInUse();
    this.openSheets++;
    const isLedElsewhere = await runInInjectionContext(this.injector, () =>
      loaded.open({ ...asked, ...(above && { above }) }),
    );
    this.openSheets--;
    // With a key of the bar, which stays in reach below a sheet, somebody has gone there.
    if (!isLedElsewhere && !this.focus.isIn('app-form-foot')) {
      this.focus.backTo(opener);
    }
  }

  private async follow(event: BrewEvent): Promise<void> {
    const isOver =
      event.kind === 'stopped' || (event.kind === 'reset' && event.shot);
    if (!isOver || this.openSheets === 0) {
      return;
    }
    if (!this.page.contains(document.activeElement)) {
      leaveField(document.body);
    }
    let isClosed: boolean;
    do {
      const top = await this.modals.getTop();
      isClosed =
        top !== undefined &&
        !top.contains(this.page) &&
        (await top.dismiss(undefined, 'cancel'));
    } while (isClosed);
  }

  /** What a sheet has to end above, see `openSheet()`: the bar of a brew that is under way. */
  public barInUse(): HTMLElement | undefined {
    return isUnderWay(this.session.state())
      ? (this.page.querySelector<HTMLElement>('app-form-foot') ?? undefined)
      : undefined;
  }
}
