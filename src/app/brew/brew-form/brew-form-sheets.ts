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
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormChange } from './brew-form-change';
import { BREW_SESSION } from './brew-form-session';
import { choiceKey } from './choice-key';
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
  private readonly brew = inject(BrewEntryState);
  private readonly editor = inject(BrewEntryEditor);
  private readonly change = inject(BrewFormChange);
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
    inject(DestroyRef).onDestroy(() =>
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
    const isLedElsewhere = await this.show(sheet, asked);
    const isTold = await this.tellOfChoice();
    if (!isLedElsewhere && !isTold) {
      focusWhenShown(this.keyFor(sheet, opener));
    }
  }

  /**
   * Whoever chooses another bean, method, grinder or source sees at once what that has changed;
   * where it has changed nothing, no sheet opens. True once the focus was led on from there.
   */
  public async tellOfChoice(): Promise<boolean> {
    if (!this.brew.isUntold()) {
      return false;
    }
    const isSeen =
      this.change.told() !== undefined && (await this.show('change'));
    // Also where it could not load: what is new is marked in the form only then.
    this.editor.choiceTold();
    return isSeen;
  }

  /** True where the sheet has led the focus somewhere itself, false also if it did not load. */
  private async show(
    sheet: BrewSheet,
    asked: Omit<SheetAsked, 'above'> = {},
  ): Promise<boolean> {
    this.isLoading = true;
    const loaded = await this.loader.load(SHEETS[sheet]);
    this.isLoading = false;
    if (!loaded) {
      return false;
    }
    const above = this.barInUse();
    const isLedElsewhere = await runInInjectionContext(this.injector, () =>
      loaded.open({ ...asked, ...(above && { above }) }),
    );
    return isLedElsewhere === true;
  }

  /** The key that was tapped can have gone with what was chosen, or be a picture. */
  private keyFor(
    sheet: BrewSheet,
    tapped: HTMLElement | null,
  ): HTMLElement | null {
    if (tapped?.isConnected && !tapped.closest('[aria-hidden="true"]')) {
      return tapped;
    }
    const isChoice = sheet === 'bean' || sheet === 'method' || sheet === 'mill';
    return (
      (isChoice ? choiceKey(this.page, sheet) : null) ??
      this.page.querySelector('h1')
    );
  }

  /** What a sheet has to end above, see `openSheet()`: the bar of a brew that is under way. */
  public barInUse(): HTMLElement | undefined {
    return isUnderWay(this.session.state()) ? formFoot(this.page) : undefined;
  }
}
