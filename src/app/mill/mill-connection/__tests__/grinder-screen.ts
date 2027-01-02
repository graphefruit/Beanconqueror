import {
  EnvironmentProviders,
  Provider,
  provideZonelessChangeDetection,
  signal,
  Type,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import {
  IonModalToken,
  ModalController,
  NavController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { GrinderType } from '../../../../classes/devices';
import { Mill } from '../../../../classes/mill/mill';
import { HeaderButtonComponent } from '../../../../components/header/header-button.component';
import { IConnectedMillDevice } from '../../../../interfaces/mill/iConnectedMillDevice';
import { IMill } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { GrinderConnection } from '../../../../services/coffeeBluetoothDevices/grinder-connection';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../../../services/uiExportImportHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { DeviceState } from '../../../../stores/devices/device-state';
import { MillActionRunner } from '../../../../stores/mills/mill-action-runner';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { fakePlatform } from '../../../../test-utils/fake-bluetooth-access';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { FakeGrinderRadio } from '../../../../test-utils/fake-grinder-radio';
import { MemoryDatabase } from '../../../../test-utils/memory-database';

export const ID = 'AA:BB:CC:DD:EE:8A';
export const NAME = 'BOOKOO MT80 0A1B2C3D';
export const OTHER_ID = 'AA:BB:CC:DD:EE:8B';
export const OTHER_NAME = 'BOOKOO MT80 4E5F6071';

/** A grinder with the model of the Motto 80; `plain` has none. */
export const MOTTO = 'motto';
export const PLAIN = 'plain';
export const SECOND = 'second';

export function grinderDevice(
  changed: Partial<IConnectedMillDevice> = {},
): IConnectedMillDevice {
  return {
    type: GrinderType.BOOKOO_MOTTO,
    bluetoothId: ID,
    bluetoothName: NAME,
    label: '',
    stayConnected: true,
    ...changed,
  };
}

function storedMill(uuid: string, fields: Partial<IMill>): IMill {
  const mill = new Mill();
  Object.assign(mill, { has_adjustable_speed: false }, fields);
  mill.config.uuid = uuid;
  return JSON.parse(JSON.stringify(mill)) as IMill;
}

/**
 * A screen about the grinder of a mill, with the real connection and the real store on a
 * fake radio and a fake database, and with what it opens, says and tells noted.
 */
export class GrinderScreen {
  public readonly radio = new FakeGrinderRadio();
  public readonly db = new MemoryDatabase();
  public readonly toast = jasmine.createSpyObj<UIToast>('UIToast', [
    'showInfoToast',
    'showActionToast',
    'showUndoToast',
  ]);
  public readonly showMessage = jasmine
    .createSpy('showMessage')
    .and.resolveTo();
  public readonly announced: string[] = [];
  public readonly dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
  public readonly navigateBack = jasmine
    .createSpy('navigateBack')
    .and.resolveTo(true);
  public readonly navigateForward = jasmine
    .createSpy('navigateForward')
    .and.resolveTo(true);
  /** What the user answers in the next sheet. */
  public answer: { role: string; data?: unknown } = { role: 'cancel' };
  public readonly openSheet = jasmine.createSpy('create').and.callFake(() =>
    Promise.resolve({
      present: () => Promise.resolve(),
      querySelector: () => null,
      onWillDismiss: () => Promise.resolve(this.answer),
      onDidDismiss: () => Promise.resolve(this.answer),
    }),
  );
  public readonly openSettings = jasmine
    .createSpy('openSettings')
    .and.resolveTo(true);
  public readonly parameters: WritableSignal<Record<string, boolean>> = signal({
    grind_size: true,
    mill_speed: true,
    mill_feed: true,
  });
  public element: HTMLElement;
  private fixture: ComponentFixture<unknown>;

  public async start(
    mills: Readonly<Record<string, Partial<IMill>>>,
    {
      inModal = false,
      route = {},
      brewsOfPlain = 0,
      phone = 'ios',
    }: {
      inModal?: boolean;
      route?: { uuid?: string; from?: string };
      brewsOfPlain?: number;
      phone?: 'ios' | 'android';
    } = {},
  ): Promise<void> {
    installFakeClock();
    this.radio.install();
    this.toast.showInfoToast.and.resolveTo();
    this.toast.showActionToast.and.resolveTo(false);
    this.toast.showUndoToast.and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [
        ...this.providers(inModal, route),
        { provide: Platform, useValue: fakePlatform(phone) },
      ],
    });
    this.db.values.set(
      'MILL',
      Object.entries(mills).map(([uuid, fields]) => storedMill(uuid, fields)),
    );
    this.db.values.set(
      'BREWS',
      Array.from({ length: brewsOfPlain }, (_, at) => ({
        config: { uuid: `brew-${at}`, unix_timestamp: 1_700_000_100 + at },
        mill: PLAIN,
        grind_size: '14',
      })),
    );
    await TestBed.inject(UIBrewStorage).initializeStorage();
    await TestBed.inject(UIMillStorage).initializeStorage();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      GRINDER: {
        OWNED_BY: 'belongs to {{name}}',
        OWN_NAME: 'from the grinder: {{name}}',
        MODEL_SCALE: 'µm, {{min}} to {{max}}',
      },
      MILL_DETAIL_SPEED_RANGE: '{{min}}–{{max}} rpm',
      MILL_SCALE_SUMMARY_MICRON: 'µm {{min}} to {{max}}',
      MILL_SCALE_SUMMARY_CLICKS: 'clicks {{min}} to {{max}}',
    });
    translate.use('en');
  }

  private providers(
    inModal: boolean,
    route: { uuid?: string; from?: string },
  ): (Provider | EnvironmentProviders)[] {
    return [
      provideZonelessChangeDetection(),
      ...this.db.providers(),
      provideTranslateService(),
      {
        provide: UISettingsStorage,
        useValue: { getSettings: () => ({}) },
      },
      {
        provide: SettingsStore,
        useValue: {
          settings: () => ({ manage_parameters: this.parameters() }),
        },
      },
      {
        provide: UIHelper,
        useValue: { isActualAppStateActive: () => true },
      },
      { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      { provide: UIToast, useValue: this.toast },
      { provide: UIAlert, useValue: { showMessage: this.showMessage } },
      {
        provide: Announcer,
        useValue: { announce: (text: string) => this.announced.push(text) },
      },
      {
        provide: UIExportImportHelper,
        useValue: { restoreAtStartFailed: () => false },
      },
      ...this.surroundings(inModal, route),
    ];
  }

  /** The phone, and the page or the dialog around the screen. */
  private surroundings(
    inModal: boolean,
    route: { uuid?: string; from?: string },
  ): Provider[] {
    return [
      {
        provide: LocalNetworkAccess,
        useValue: { openSettings: this.openSettings },
      },
      { provide: TabletLayoutService, useValue: { tablet: () => false } },
      { provide: ModalController, useValue: { create: this.openSheet } },
      {
        provide: NavController,
        useValue: {
          navigateBack: this.navigateBack,
          navigateForward: this.navigateForward,
        },
      },
      {
        provide: MillActionRunner,
        useFactory: (commands: MillCommands) => ({
          unarchive: ({ uuid }: { uuid: string }) => commands.unarchive(uuid),
        }),
        deps: [MillCommands],
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap({ uuid: route.uuid }),
            queryParamMap: convertToParamMap({ from: route.from }),
          },
        },
      },
      ...(inModal
        ? [{ provide: IonModalToken, useValue: { dismiss: this.dismiss } }]
        : []),
    ];
  }

  /** Shows `component` with these inputs. */
  public async show<T>(
    component: Type<T>,
    inputs: Readonly<Record<string, unknown>>,
  ): Promise<T> {
    const fixture = TestBed.createComponent(component);
    this.fixture = fixture;
    Object.entries(inputs).forEach(([name, value]) =>
      fixture.componentRef.setInput(name, value),
    );
    this.element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await this.go();
    return fixture.componentInstance;
  }

  /** The screen that is shown. */
  public page<T>(): T {
    return this.fixture.componentInstance as T;
  }

  public async go(ms = 0): Promise<void> {
    await advance(ms);
    for (let turn = 0; turn < 4; turn++) {
      TestBed.tick();
      await advance();
    }
  }

  /** Waits in real time, e.g. until a part of the app is loaded. */
  public async until(isDone: () => boolean): Promise<void> {
    for (let frame = 0; frame < 120 && !isDone(); frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await this.go();
    }
  }

  public close(): void {
    this.fixture.destroy();
  }

  public async end(): Promise<void> {
    this.fixture?.destroy();
    TestBed.tick();
    await advance(60_000);
    discardPendingTimers();
    uninstallFakeClock();
    this.radio.uninstall();
  }

  /** What is stored, as plain data without the count of its changes. */
  public stored(uuid: string): IMill {
    return this.db
      .entries<IMill>('MILL')
      .find((one) => one.config.uuid === uuid);
  }

  public get writes(): number {
    return this.db.writes('MILL');
  }

  public async forgetElsewhere(uuid: string): Promise<void> {
    await TestBed.inject(MillCommands).forgetGrinder(uuid);
    await this.go();
  }

  /** The user takes the access back in the settings; Android shows no question any more. */
  public forbidBluetooth(): void {
    const bluetooth = TestBed.inject(CoffeeBluetoothDevicesService);
    spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(false);
    spyOn(bluetooth, 'permissionAskable').and.resolveTo(false);
  }

  /** The app connects its saved devices after the start. */
  public appConnects(isRunning: boolean): void {
    TestBed.inject(DeviceState).setStartConnectionRunning(isRunning);
  }

  public background(): void {
    TestBed.inject(GrinderConnection).pause();
  }

  public foreground(): void {
    TestBed.inject(GrinderConnection).resume();
  }

  public button(name: string): HTMLElement | undefined {
    // Ionic takes the name of a button in the head away into its shadow.
    const inHead = this.fixture.debugElement
      .queryAll(By.directive(HeaderButtonComponent))
      .find(
        ({ componentInstance }) =>
          (componentInstance as HeaderButtonComponent).ariaLabel() === name,
      );
    return inHead
      ? (inHead.nativeElement as HTMLElement).querySelector<HTMLElement>(
          'ion-button',
        )
      : [
          ...this.element.querySelectorAll<HTMLElement>('button, ion-button'),
        ].find((one) => one.textContent.includes(name));
  }

  public async press(name: string): Promise<void> {
    const button = this.button(name);
    if (!button) {
      throw new Error(`No button ${name} in: ${this.text}`);
    }
    button.click();
    await this.go();
  }

  public get text(): string {
    return this.element.textContent.replace(/\s+/g, ' ');
  }

  public shows(text: string): boolean {
    return this.text.includes(text);
  }

  public get values(): string[] {
    return [...this.element.querySelectorAll('.value app-sentence')].map(
      (one) => one.textContent.replace(/\s+/g, ' ').trim(),
    );
  }

  public get hints(): string[] {
    return [
      ...this.element.querySelectorAll('app-reported-values .entry > .hint'),
    ].map((one) => one.textContent.trim());
  }

  public get infos(): string[] {
    return this.toast.showInfoToast.calls.allArgs().map(([text]) => text);
  }
}
