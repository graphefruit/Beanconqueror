import { EnvironmentProviders, Provider, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { defineCustomElement as defineCheckbox } from '@ionic/core/components/ion-checkbox.js';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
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
import { MemoryDatabase } from './memory-database';

/** Ionic renders its controls asynchronously. */
export async function until(condition: () => boolean): Promise<void> {
  for (let frame = 0; frame < 120 && !condition(); frame++) {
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
      },
    );
  public readonly eventQueue = jasmine.createSpyObj<EventQueueService>(
    'EventQueueService',
    ['dispatch'],
  );
  public platforms: string[] = [];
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
    defineCheckbox();
    this.given({});
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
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
            hideLoadingSpinner: () => Promise.resolve(),
          },
        },
        { provide: ModalController, useValue: this.modalCtrl },
        {
          provide: Platform,
          useValue: { is: (name: string) => this.platforms.includes(name) },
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
      [...this.element.querySelectorAll('ion-checkbox')].every(
        (each) => each.getAttribute('role') === 'checkbox',
      ),
    );
    // Ionic writes a changed control, e.g. a checkbox set back after a failed
    // write, in the next animation frame, and the names once it has rendered.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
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

  /** Taps the checkbox and waits until the change is stored. */
  public async tap(element: HTMLElement): Promise<void> {
    const before = element.getAttribute('aria-checked');
    element.click();
    await this.settle();
    await until(() => element.getAttribute('aria-checked') !== before);
    await this.fixture.whenStable();
    this.fixture.detectChanges();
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
