import {
  ElementRef,
  inject,
  Injectable,
  Injector,
  runInInjectionContext,
} from '@angular/core';

import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import type { SheetAsked, SheetModule } from '../sheets/sheet-opener';
import { BREW_SESSION } from './brew-form-session';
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
 * own that opens it and brings its answer into the brew, see SheetOpener.
 */
@Injectable()
export class BrewFormSheets {
  private readonly loader = inject(ScreenLoader);
  private readonly injector = inject(Injector);
  private readonly session = inject(BREW_SESSION);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef);

  /** It loads: a second tap opens no second one. */
  private isLoading = false;

  public async open(
    sheet: BrewSheet,
    asked: Omit<SheetAsked, 'above'> = {},
  ): Promise<void> {
    if (this.isLoading) {
      return;
    }
    this.isLoading = true;
    const loaded = await this.loader.load(SHEETS[sheet]);
    this.isLoading = false;
    const above = this.barInUse();
    await (loaded &&
      runInInjectionContext(this.injector, () =>
        loaded.open({ ...asked, ...(above && { above }) }),
      ));
  }

  /** The bar that has to stay in reach: that of a brew which is under way. */
  private barInUse(): HTMLElement | null {
    const { phase } = this.session.state();
    return phase === 'before' || phase === 'done'
      ? null
      : this.page.nativeElement.querySelector<HTMLElement>('app-form-foot');
  }
}
