import {
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  Injector,
  runInInjectionContext,
} from '@angular/core';

import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import type { SheetAsked, SheetModule } from '../sheets/sheet-opener';
import { BREW_SESSION } from './brew-form-session';
import { formFoot } from './form-foot';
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

/** What can be tapped to open one; a button of Ionic hides the native one. */
const KEYS = 'ion-button, button, a, [tabindex]';

/**
 * The sheets and pages that open over the form of a brew, by their names. Each has a file of its
 * own that opens it and brings its answer into the brew, see SheetOpener.
 */
@Injectable()
export class BrewFormSheets {
  private readonly loader = inject(ScreenLoader);
  private readonly injector = inject(Injector);
  private readonly session = inject(BREW_SESSION);
  private readonly destroyRef = inject(DestroyRef);
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** It loads: a second tap opens no second one. */
  private isLoading = false;
  /** WebKit gives a key that is tapped no focus, so nobody else knows where to lead back to. */
  private tapped: HTMLElement | null = null;

  constructor() {
    const note = ({ target }: MouseEvent) => {
      this.tapped = (target as HTMLElement).closest<HTMLElement>(KEYS);
    };
    this.page.addEventListener('click', note, { capture: true });
    this.destroyRef.onDestroy(() =>
      this.page.removeEventListener('click', note, { capture: true }),
    );
  }

  public async open(
    sheet: BrewSheet,
    asked: Omit<SheetAsked, 'above'> = {},
  ): Promise<void> {
    if (this.isLoading) {
      return;
    }
    const opener = this.tapped;
    this.isLoading = true;
    const loaded = await this.loader.load(SHEETS[sheet]);
    this.isLoading = false;
    if (!loaded || this.destroyRef.destroyed) {
      return;
    }
    const above = this.barInUse();
    const isLedElsewhere = await runInInjectionContext(this.injector, () =>
      loaded.open({ ...asked, ...(above && { above }) }),
    );
    if (!isLedElsewhere) {
      // The key can have gone with what was chosen.
      focusWhenShown(
        opener?.isConnected ? opener : this.page.querySelector('h1'),
      );
    }
  }

  /** What a sheet has to end above, see `openSheet()`: the bar of a brew that is under way. */
  public barInUse(): HTMLElement | undefined {
    return isUnderWay(this.session.state()) ? formFoot(this.page) : undefined;
  }
}
