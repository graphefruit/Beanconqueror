import { EnvironmentProviders, Provider, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { defineCustomElement as defineCheckbox } from '@ionic/core/components/ion-checkbox.js';
import { defineCustomElement as defineToggle } from '@ionic/core/components/ion-toggle.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import de from '../assets/i18n/de.json';
import en from '../assets/i18n/en.json';
import { Settings } from '../classes/settings/settings';
import { ISettings } from '../interfaces/settings/iSettings';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { EventQueueService } from '../services/queueService/queue-service.service';
import { UIAlert } from '../services/uiAlert';
import { UILog } from '../services/uiLog';
import { UISettingsStorage } from '../services/uiSettingsStorage';
import { accessibleName } from './accessible-name';
import { drainMicrotasks } from './fake-clock';
import { runFramesAtOnce } from './frames-at-once';
import { MemoryDatabase } from './memory-database';

/** Longer than it takes to load a part of the app, or to store a setting. */
const LONGEST_WAIT_MS = 2000;

/** Ionic renders its controls asynchronously. */
export async function until(condition: () => boolean): Promise<void> {
  const asked = performance.now();
  while (!condition() && performance.now() - asked < LONGEST_WAIT_MS) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/**
 * The name a screen reader reads: Ionic's aria-labelledby points into its
 * shadow root and is not followed, so aria-label or else the slotted text.
 */
export function nameOf(element: Element): string {
  return element.getAttribute('aria-label') ?? accessibleName(element);
}

/** A section of the settings page on stored settings in memory. */
export class SectionHarness<T> {
  public readonly db = new MemoryDatabase();
  public readonly showMessage = jasmine
    .createSpy('showMessage')
    .and.resolveTo();
  public readonly showConfirm = jasmine
    .createSpy('showConfirm')
    .and.resolveTo('YES');
  public readonly modal = {
    present: jasmine.createSpy('present').and.resolveTo(),
    querySelector: jasmine.createSpy('querySelector').and.returnValue(null),
    onWillDismiss: jasmine
      .createSpy('onWillDismiss')
      .and.resolveTo({ data: undefined }),
  };
  public readonly modalCtrl = {
    create: jasmine
      .createSpy('create')
      .and.callFake(() => Promise.resolve(this.modal)),
  };
  public readonly bluetoothEvents = new Subject<number>();
  public readonly bluetooth =
    jasmine.createSpyObj<CoffeeBluetoothDevicesService>(
      'CoffeeBluetoothDevicesService',
      {
        attachOnEvent: this.bluetoothEvents.asObservable(),
        getScale: undefined,
        getPressureDevice: undefined,
        getTemperatureDevice: undefined,
        getRefractometerDevice: undefined,
        disconnect: Promise.resolve(true),
        disconnectPressureDevice: Promise.resolve(true),
        disconnectTemperatureDevice: Promise.resolve(true),
        disconnectRefractometerDevice: Promise.resolve(true),
        disconnectById: Promise.resolve(),
        useScale: undefined,
        endScaleTrial: undefined,
        leaveScale: Promise.resolve(true),
        connectScale: Promise.resolve('connected'),
      },
    );
  public readonly eventQueue = jasmine.createSpyObj<EventQueueService>(
    'EventQueueService',
    ['dispatch'],
  );
  public platforms: string[] = [];
  /** The user is back in the app. */
  public readonly resume = new Subject<void>();
  public fixture: ComponentFixture<T>;

  public constructor(
    private readonly section: Type<T>,
    private readonly providers: (Provider | EnvironmentProviders)[] = [],
  ) {}

  public get component(): T {
    return this.fixture.componentInstance;
  }

  public get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  /** What is stored. */
  public stored(): ISettings {
    return (this.db.values.get('SETTINGS') as ISettings[])[0];
  }

  /** The settings stored before the section is shown. */
  public initial: ISettings;

  public given(fields: Partial<ISettings>): void {
    this.initial = JSON.parse(
      JSON.stringify(Object.assign(new Settings(), fields)),
    ) as ISettings;
    this.db.values.set('SETTINGS', [this.initial]);
  }

  /** Call inside `beforeEach`. */
  public configure(): void {
    runFramesAtOnce();
    defineCheckbox();
    defineToggle();
    this.given({});
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        ...this.db
          .providers()
          .filter(
            (provider) =>
              (provider as { provide?: unknown }).provide !== TranslateService,
          ),
        {
          provide: UIAlert,
          useValue: {
            showMessage: this.showMessage,
            showConfirm: this.showConfirm,
            showLoadingSpinner: () => Promise.resolve(),
            showLoadingCount: () => Promise.resolve(),
            setLoadingCount: () => undefined,
            hideLoadingSpinner: () => Promise.resolve(),
          },
        },
        { provide: ModalController, useValue: this.modalCtrl },
        {
          provide: Platform,
          useValue: {
            is: (name: string) => this.platforms.includes(name),
            resume: this.resume,
          },
        },
        { provide: CoffeeBluetoothDevicesService, useValue: this.bluetooth },
        { provide: EventQueueService, useValue: this.eventQueue },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj<UILog>('UILog', [
            'log',
            'info',
            'warn',
            'error',
            'debug',
          ]),
        },
        ...this.providers,
      ],
    });
  }

  /** Inputs of the section, set before it renders, e.g. its group. */
  public inputs: Readonly<Record<string, unknown>> = {};

  public async render(language: 'en' | 'de' = 'en'): Promise<HTMLElement> {
    // A storage loads it only once it could not store, and settle() waits for nothing that loads.
    await import('../services/uiAlert');
    const storage = TestBed.inject(UISettingsStorage);
    await storage.initializeStorage();
    await storage.storageReady();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, language === 'en' ? en : de);
    translate.use(language);
    this.fixture = TestBed.createComponent(this.section);
    for (const [name, value] of Object.entries(this.inputs)) {
      this.fixture.componentRef.setInput(name, value);
    }
    await this.settle();
    return this.element;
  }

  public async settle(): Promise<void> {
    this.fixture.detectChanges();
    await this.fixture.whenStable();
    await until(() =>
      [...this.element.querySelectorAll('ion-checkbox, ion-toggle')].every(
        (each) => each.hasAttribute('role'),
      ),
    );
    // Ionic writes a changed control, e.g. a checkbox set back after a failed
    // write, in the next animation frame, and the names once it has rendered.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await drainMicrotasks();
    this.fixture.detectChanges();
  }

  public t(key: string, params?: Record<string, string>): string {
    return TestBed.inject(TranslateService).instant(key, params) as string;
  }

  public checkboxes(): HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>('ion-checkbox')];
  }

  public checkbox(name: string): HTMLElement | undefined {
    return this.checkboxes().find((each) => nameOf(each) === name);
  }

  public switches(): HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>('ion-toggle')];
  }

  public switch(name: string): HTMLElement | undefined {
    return this.switches().find((each) => nameOf(each) === name);
  }

  /**
   * Taps the checkbox or switch and waits until the change is stored. One that
   * the section takes back, as when it could not be stored, may never show.
   */
  public async tap(element: HTMLElement): Promise<void> {
    const control = element as HTMLIonCheckboxElement | HTMLIonToggleElement;
    const shown = element.getAttribute('aria-checked');
    const { checked } = control;
    let changed = false;
    element.addEventListener('ionChange', () => (changed = true), {
      once: true,
    });
    element.click();
    await this.settle();
    await until(
      () =>
        element.getAttribute('aria-checked') !== shown ||
        (changed && control.checked === checked),
    );
    await this.fixture.whenStable();
    this.fixture.detectChanges();
  }

  /** The button of the choice row of a setting, found by its shown name. */
  public choiceRow(name: string): HTMLButtonElement | undefined {
    return [
      ...this.element.querySelectorAll<HTMLButtonElement>(
        'app-choice-row button',
      ),
    ].find((each) => each.querySelector('.label')?.textContent.trim() === name);
  }

  /**
   * Opens the choice of a row, chooses `value` in its sheet (or closes it
   * without one) and waits until the page is settled.
   */
  public async choose(name: string, value?: unknown): Promise<void> {
    this.modal.onWillDismiss.and.resolveTo(
      value === undefined
        ? { data: undefined, role: 'cancel' }
        : { data: value, role: 'choose' },
    );
    const row = this.choiceRow(name);
    if (!row) {
      throw new Error(`No choice row named ${name}`);
    }
    row.click();
    await this.settle();
    await this.fixture.whenStable();
    await this.settle();
  }

  /** The options the last opened choice offered, and the value it marked. */
  public offered(): { options: { value: unknown }[]; value: unknown } {
    const props = (
      this.modalCtrl.create.calls.mostRecent().args[0] as {
        componentProps: { options: { value: unknown }[]; value: unknown };
      }
    ).componentProps;
    return { options: props.options, value: props.value };
  }

  /** The value field of the stepper of a setting, found by its name. */
  public stepper(name: string): HTMLInputElement | undefined {
    return [
      ...this.element.querySelectorAll<HTMLInputElement>('app-stepper input'),
    ].find((each) => each.getAttribute('aria-label')?.split(',')[0] === name);
  }

  /** Types a value into a stepper and waits until the page is settled. */
  public async typeInto(field: HTMLInputElement, text: string): Promise<void> {
    field.value = text;
    field.dispatchEvent(new Event('change'));
    await this.settle();
    await this.fixture.whenStable();
    await this.settle();
  }

  /** A field of the section that its template uses. */
  public field<F>(name: string): F {
    return (this.component as unknown as Record<string, F>)[name];
  }

  /** Lets a section method run as if its control was used. */
  public call<R>(method: string, ...args: unknown[]): R {
    return (
      this.component as unknown as Record<string, (...a: unknown[]) => R>
    )[method](...args);
  }
}
