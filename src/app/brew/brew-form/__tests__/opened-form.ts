import {
  signal,
  type Provider,
  type Type,
  type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import {
  AlertController,
  IonModalToken,
  ModalController,
} from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import type { Measured } from '../../../../brew-session/brew-session';
import { MachineConnections } from '../../../../brew-session/machine-connections.service';
import { afterFrame } from '../../../../classes/angular/after-frame';
import { Settings } from '../../../../classes/settings/settings';
import { BrewFeedback } from '../../../../components/brews/brew-feedback';
import { ReducedMotion } from '../../../../services/a11y/reduced-motion.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import {
  kitchen,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { BrewSaveRunner } from '../../../../stores/brews/brew-save-runner';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { AskedQuestions } from '../../../../test-utils/asked-questions';
import { provideStandIn } from '../../../../test-utils/provide-stand-in';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { StandInSession } from '../../../../test-utils/stand-in-session';
import { BrewEntryState } from '../brew-entry-state';
import { BrewFormSources, type FormSources } from '../brew-form-sources';
import { FormModal } from './form-modal';
import { formSources } from './held-brew';
import { PhotoFiles } from './photo-files';
import { ShownMessages } from './shown-messages';
import { StoredBrews } from './stored-brews';

/** Nobody has brewed with anything, and nothing is changed in a grinder. */
const QUIET_STORES: Provider[] = [
  {
    provide: MillCommands,
    useValue: { installBurr: () => Promise.resolve(false) },
  },
  { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
];

function settingsIn(stored: Kitchen) {
  return {
    ...new Settings(),
    // A brew that begins stays in the form, unless a spec sets it.
    bluetooth_scale_maximize_on_start_timer: false,
    ...stored.settings,
    brew_rating: 5,
    brew_rating_steps: 1,
  };
}

/** The stores of the settings; what the page changes in them is noted, and counts. */
function settingsProviders(
  inUse: WritableSignal<object>,
  changes: object[],
): Provider[] {
  const change = (some: object) => {
    changes.push(some);
    inUse.update((before) => ({ ...before, ...some }));
    return Promise.resolve(true);
  };
  return [
    { provide: UISettingsStorage, useValue: { getSettings: () => inUse() } },
    { provide: SettingsStore, useValue: { settings: inUse } },
    { provide: SettingsCommands, useValue: { change } },
  ];
}

/**
 * A page with the form of a brew on a stand-in for its session, as it is rendered. It comes in
 * over several frames, so a spec runs them at once (runFramesAtOnce).
 */
export class OpenedForm<P> {
  public readonly session = new StandInSession();
  public readonly tracked: string[] = [];
  /** What it has changed in the settings. */
  public readonly changes: object[] = [];
  public readonly modal = new FormModal();
  public readonly questions = new AskedQuestions();
  public readonly messages = new ShownMessages();
  public readonly files = new PhotoFiles();
  public readonly stores = new StoredBrews();
  public readonly movesLess = signal(false);
  public readonly brew: BrewEntryState;
  /** Of its method, for a spec that gives the form no other. */
  public readonly machine = new StandInMachine();
  /** With the session and its mode, for voice, vibration and messages. */
  public readonly followed = jasmine.createSpy('follow');
  private readonly page: ComponentFixture<P>;

  constructor(
    page: Type<P>,
    inputs: Readonly<Record<string, unknown>> = {},
    stored: Kitchen = kitchen(),
  ) {
    const settings = settingsIn(stored);
    const sources = formSources(stored, settings);
    TestBed.configureTestingModule({
      imports: [page],
      providers: [
        provideTranslateService(),
        provideStandIn(this.session),
        // A method with a machine is for the specs that say how that stands.
        {
          provide: MachineConnections,
          useValue: { of: () => this.machine },
        },
        { provide: BrewFeedback, useValue: { follow: this.followed } },
        ...settingsProviders(
          sources.settings as WritableSignal<object>,
          this.changes,
        ),
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: (_title: string, action: string) =>
              this.tracked.push(action),
          },
        },
        {
          provide: ThemeService,
          useValue: {
            darkenStatusBar: () => undefined,
            dark: signal(false),
          },
        },
        { provide: ReducedMotion, useValue: { on: this.movesLess } },
        // The axes of the live view begin at the weights of the last brews.
        ...QUIET_STORES,
        {
          provide: IonModalToken,
          useValue: this.modal.element,
        },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: this.questions },
        { provide: UIToast, useValue: this.messages },
        { provide: BrewSaveRunner, useValue: this.stores },
        ...this.files.providers(),
      ],
    });
    TestBed.overrideProvider(BrewFormSources, { useValue: sources });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', english);
    translate.use('en');
    this.page = TestBed.createComponent(page);
    Object.entries(inputs).forEach(([name, value]) =>
      this.page.componentRef.setInput(name, value),
    );
    this.brew = this.page.debugElement.injector.get(BrewEntryState);
    document.body.append(this.element);
  }

  public get element(): HTMLElement {
    return this.page.nativeElement as HTMLElement;
  }

  /** Somebody has set something up meanwhile. */
  public setUp(more: Partial<ReturnType<FormSources['choice']>>): void {
    const { choice } = TestBed.inject(BrewFormSources);
    (choice as WritableSignal<ReturnType<FormSources['choice']>>).update(
      (before) => ({ ...before, ...more }),
    );
  }

  /** Gives the page the window of a phone, where a case measures. */
  public resize(width: number, height: number): void {
    Object.assign(this.element.style, {
      position: 'fixed',
      inset: '0 auto auto 0',
      width: `${width}px`,
      height: `${height}px`,
    });
  }

  /** Waits until the form is there with all its cards, and the live view ready below it. */
  public async filled(): Promise<void> {
    await this.drawn();
    this.modal.present();
    for (let i = 0; i < 40 && !this.isReady(); i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await this.drawn();
    }
  }

  public isBusy(): boolean {
    return this.element.querySelector('[aria-busy="true"]') !== null;
  }

  private isReady(): boolean {
    const isLiveViewDue = this.session.state().phase === 'before';
    return (
      !this.isBusy() &&
      (!isLiveViewDue || this.all('app-live-view .hydrated').length > 0)
    );
  }

  public async drawn(): Promise<void> {
    await this.page.whenStable();
  }

  /** With what waits for a frame of its own, see afterFrame(). */
  public async settled(): Promise<void> {
    await new Promise((resolve) => afterFrame(() => resolve(undefined)));
    await this.drawn();
  }

  public find<E extends HTMLElement = HTMLElement>(selector: string): E {
    const found = this.element.querySelector<E>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  public all<E extends HTMLElement = HTMLElement>(selector: string): E[] {
    return [...this.element.querySelectorAll<E>(selector)];
  }

  /** The number that is typed under this name, whatever its unit is. */
  public number(name: string): HTMLInputElement {
    const fields = [...this.element.querySelectorAll('input')];
    const nameOf = ({ ariaLabel, labels }: HTMLInputElement) =>
      ariaLabel ?? `${labels?.[0]?.textContent.trim()},`;
    const found = fields.find((field) => nameOf(field).startsWith(`${name},`));
    if (!found) {
      const names = fields.map(nameOf).join('; ');
      throw new Error(`There is no number "${name}", only ${names}`);
    }
    return found;
  }

  /** Runs something of the page's own, such as a class that only it provides. */
  public get<T>(token: Type<T>): T {
    return this.page.debugElement.injector.get(token);
  }

  public async brews(measured: Measured): Promise<void> {
    this.session.start();
    await this.drawn();
    this.session.measured.update((before) => ({ ...before, ...measured }));
    this.session.stop();
    await this.drawn();
  }

  /** How often the page has closed its modal. */
  public get closed(): number {
    return this.modal.closed;
  }

  public close(): void {
    this.page.destroy();
    this.session.dispose();
    this.element.remove();
  }
}
