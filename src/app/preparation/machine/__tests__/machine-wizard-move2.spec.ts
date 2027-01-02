import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import german from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IConnectedPreparationDevice } from '../../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIToast } from '../../../../services/uiToast';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  FakeBluetoothAccess,
  fakePlatform,
} from '../../../../test-utils/fake-bluetooth-access';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { FakeMove2 } from '../../../../test-utils/fake-move2';
import { MachineWizardComponent } from '../machine-wizard.component';
import { MachineWrites } from '../machine-writes';

/** The wizard with the real driver of a Move 2, on a plugin that notes what it is asked for. */
describe('MachineWizardComponent with a Move 2', () => {
  let move2: FakeMove2;
  let fixture: ComponentFixture<MachineWizardComponent>;
  let element: HTMLElement;
  let connection: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let platform: ReturnType<typeof fakePlatform>;

  beforeEach(() => {
    installFakeClock();
    move2 = new FakeMove2();
    move2.install();
    connection = jasmine.createSpy('connection').and.resolveTo(true);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    platform = fakePlatform('android');
    const scanForDevicesAndReport = () =>
      of({ id: move2.id, name: 'MOVE2-4F1A' });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        ...move2.providers({
          ...new FakeBluetoothAccess(),
          scanForDevicesAndReport,
        }),
        { provide: Platform, useValue: platform },
        { provide: LocalNetworkAccess, useValue: {} },
        { provide: MachineWrites, useValue: { connection } },
        { provide: SettingsStore, useValue: { settings: () => ({}) } },
        { provide: UIAlert, useValue: {} },
        {
          provide: UIToast,
          useValue: { showInfoToast: () => Promise.resolve() },
        },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: IonModalToken, useValue: { dismiss } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MACHINE_CONNECT: { CONNECTING: 'Connecting {{name}}' },
    });
    translate.use('en');
  });

  afterEach(async () => {
    fixture.destroy();
    await advance(30_000);
    discardPendingTimers();
    uninstallFakeClock();
    move2.remove();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  async function go(ms = 0): Promise<void> {
    await advance(ms);
    fixture.detectChanges();
    await advance();
    fixture.detectChanges();
  }

  /** The wizard for a method that is such a machine and has none yet; its row is pressed. */
  async function pressed(): Promise<void> {
    const method = move2.method(PREPARATION_TYPES.MOVE2);
    Object.assign(method.connectedPreparationDevice, {
      type: 'NONE',
      bluetoothId: '',
      bluetoothName: '',
    });
    fixture = TestBed.createComponent(MachineWizardComponent);
    fixture.componentRef.setInput('preparation', method);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await go();
    press('MOVE2-4F1A');
    await go();
  }

  /** Without a shot it reports nothing. */
  async function connected(): Promise<void> {
    await pressed();
    await go(250);
  }

  /** In the words of the app, whose lengths make its height. */
  async function connectedIn(width: number, textSize: number): Promise<void> {
    await connected();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.use('de');
    document.documentElement.style.fontSize = `${textSize}%`;
    refreshTextScale(document);
    (fixture.nativeElement as HTMLElement).style.cssText =
      `display: block; width: ${width}px`;
    await go();
  }

  function press(name: string): void {
    const button = [
      ...element.querySelectorAll<HTMLElement>('button, ion-button'),
    ].find(
      (one) =>
        one.textContent.includes(name) ||
        one.getAttribute('aria-label') === name,
    );
    button.click();
  }

  /** What keeps the room of another state is not shown. */
  const shows = (text: string) =>
    element.innerText.replaceAll('\u2011', '-').includes(text);
  const values = () =>
    [...element.querySelectorAll<HTMLElement>('.value')]
      .filter((one) => getComputedStyle(one).visibility === 'visible')
      .map((one) => one.textContent.replace(/\s+/g, ' ').trim());

  it('is connected with the link itself and promises no values', async () => {
    let link: () => void = () => undefined;
    const { ble } = window as unknown as {
      ble: Record<'connect', (...args: never[]) => void>;
    };
    const { connect } = ble;
    spyOn(ble, 'connect').and.callFake((...args: never[]) => {
      link = () => connect.apply(ble, args);
    });
    await pressed();
    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeFalse();
    expect(shows('Connecting MOVE2-4F1A')).toBeTrue();
    expect(shows('MACHINE_CONNECT.READS_ONLY')).toBeTrue();

    link();
    await go();
    for (const wait of [0, 2000, 60_000]) {
      await go(wait);
      expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
      expect(values()).toEqual([]);
      expect(shows('MACHINE_CONNECT.TELLS_NOW')).toBeFalse();
      expect(shows('MACHINE_CONNECT.COMPARE')).toBeFalse();
      expect(shows('MACHINE_CONNECT.VALUES_WITH_A_SHOT')).toBeTrue();
    }
    expect(connection).not.toHaveBeenCalled();
    expect(move2.writes).toBe(0);
  });

  it('shows its temperature as it changes once it reports one, and never its pressure', async () => {
    await connected();
    move2.reportPressure(2.4);
    await go(250);
    expect(values()).toEqual([]);

    for (const degrees of [93, 94]) {
      move2.reportTemperature(degrees);
      await go(250);
      expect(values()).toEqual([`${degrees} °C`]);
    }
    expect(shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
    expect(shows('MACHINE_CONNECT.COMPARE')).toBeTrue();
  });

  for (const [width, textSize] of [
    [320, 100],
    [390, 100],
    [320, 200],
    [390, 200],
    [700, 100],
    [820, 100],
  ] as const) {
    it(`keeps the switches where they are as a temperature comes and the link is lost, at ${width} and ${textSize} %`, async () => {
      await connectedIn(width, textSize);
      const top = (selector: string) =>
        element.querySelector(selector).getBoundingClientRect().top;
      const place = () =>
        top('app-machine-done > app-detail-group') - top('app-connected-card');
      const before = place();
      const expectSamePlace = (when: string) =>
        expect(Math.abs(place() - before))
          .withContext(when)
          .toBeLessThanOrEqual(1);

      move2.reportTemperature(93);
      await go(250);
      expect(values()).toEqual(['93 °C']);
      expectSamePlace('with a temperature');

      move2.ble.goOutOfReach();
      await go(250);
      expect(shows('Verbindung verloren')).toBeTrue();
      expectSamePlace('once it is lost');

      press('Erneut versuchen');
      await go();
      expect(shows('Verbinde MOVE2-4F1A')).toBeTrue();
      expectSamePlace('while it connects again');
    });
  }

  /** The cards in their order, and the key and the last words of the one that is lost. */
  function lostCard() {
    const card = element
      .querySelector('app-reported-values')
      .closest('.places');
    const shown = [
      ...card.querySelectorAll<HTMLElement>('button, .note'),
    ].filter((one) => getComputedStyle(one).visibility === 'visible');
    const [key] = shown;
    expect(key.textContent.trim()).toBe('Erneut versuchen');
    const { bottom } = card.getBoundingClientRect();
    return {
      key,
      roomBelow: bottom - shown.at(-1).getBoundingClientRect().bottom,
    };
  }

  for (const [width, textSize, room] of [
    [320, 100, 60],
    [390, 100, 60],
    [700, 100, 60],
    [320, 200, 40],
    [360, 200, 60],
    [390, 200, 40],
    [430, 200, 60],
  ]) {
    it(`leaves no large empty room in the card of one that is lost, at ${width} and ${textSize} %`, async () => {
      await connectedIn(width, textSize);
      move2.reportTemperature(93);
      await go(250);
      move2.ble.goOutOfReach();
      await go(250);
      expect(lostCard().roomBelow).toBeLessThan(room);
    });
  }

  for (const textSize of [100, 200]) {
    it(`has the way back right below "connection lost", before the switches, at ${textSize} %`, async () => {
      await connectedIn(320, textSize);
      move2.ble.goOutOfReach();
      await go(250);
      const { key } = lostCard();
      const heading = key
        .closest('app-detail-group')
        .querySelector('h2, h3')
        .getBoundingClientRect();
      expect(key.getBoundingClientRect().top - heading.bottom).toBeLessThan(60);
      const cards = [...element.querySelector('app-machine-done').children].map(
        (card) =>
          card.querySelector('app-connected-card, app-reported-values')
            ?.tagName ?? card.tagName,
      );
      expect(cards).toEqual([
        'APP-CONNECTED-CARD',
        'APP-REPORTED-VALUES',
        'APP-DETAIL-GROUP',
      ]);
    });
  }

  it('keeps the row of a temperature it has reported, without its value, once it is lost', async () => {
    await connected();
    move2.reportTemperature(93);
    await go(250);
    move2.ble.goOutOfReach();
    await go(250);
    expect(values()).toEqual(['–']);
    expect(shows('MACHINE_CONNECT.TELLS_NOW')).toBeTrue();
  });

  it('lets go of it before it is stored, and has sent it nothing', async () => {
    await connected();
    connection.and.callFake(() => {
      expect(move2.isFree).toBeTrue();
      return Promise.resolve(true);
    });
    press('PREPARATION_MACHINE_DONE');
    await go();

    const [method, change] = connection.calls.mostRecent().args as [
      { connectedPreparationDevice: IConnectedPreparationDevice },
      (device: IConnectedPreparationDevice) => IConnectedPreparationDevice,
    ];
    expect(change(method.connectedPreparationDevice)).toEqual(
      jasmine.objectContaining({
        type: 'MOVE2',
        bluetoothId: move2.id,
        bluetoothName: 'MOVE2-4F1A',
      }),
    );
    expect(dismiss).toHaveBeenCalledWith(undefined, 'done');
    expect(move2.writes).toBe(0);
  });

  it('connects it again where it could not be stored', async () => {
    await connected();
    connection.and.resolveTo(false);
    press('PREPARATION_MACHINE_DONE');
    await go();

    expect(dismiss).not.toHaveBeenCalled();
    expect(move2.connects).toBe(2);
    await go(250);
    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
  });

  it('goes back to the machines found on Cancel, also where it connects after that', async () => {
    let connectedLate: () => void = () => undefined;
    const plugin = (
      window as unknown as {
        ble: Record<'connect', (...args: never[]) => void>;
      }
    ).ble;
    spyOn(plugin, 'connect').and.callFake(
      (_id: string, done: () => void) => (connectedLate = done),
    );
    await pressed();
    press('CANCEL');
    await go();
    move2.links.length = 0;
    connectedLate();
    await go(30_000);

    expect(move2.links).toEqual(['disconnect']);
    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeFalse();
    expect(
      element.querySelectorAll(
        'ul[aria-label=PREPARATION_MACHINE_FOUND_GROUP] button',
      ).length,
    ).toBe(1);
  });

  it('tells of one that does not connect within 20 seconds, and tries the same again', async () => {
    move2.ble.inReach = false;
    await pressed();
    await go(20_000);
    expect(shows('MACHINE_CONNECT.FAILED_TITLE')).toBeTrue();
    expect(move2.isFree).toBeTrue();
    const { connects } = move2;

    move2.ble.inReach = true;
    await go(60_000);
    expect(move2.connects).toBe(connects);

    press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
    await go(750);
    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
  });

  it('searches for another one after it did not connect', async () => {
    move2.ble.inReach = false;
    await pressed();
    await go(20_000);
    press('MACHINE_CONNECT.OTHER');
    await go();
    expect(shows('MACHINE_CONNECT.FAILED_TITLE')).toBeFalse();
    expect(shows('MOVE2-4F1A')).toBeTrue();
  });

  it('keeps one that is lost in the last step, and connects it again on request', async () => {
    await connected();
    move2.ble.goOutOfReach();
    await go();
    expect(shows('MACHINE_CONNECT.LOST_TITLE')).toBeTrue();
    expect(values()).toEqual([]);

    move2.ble.inReach = true;
    press('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
    await go(250);
    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
    expect(shows('MACHINE_CONNECT.LOST_TITLE')).toBeFalse();
  });

  for (const { way, leave } of [
    {
      way: '‹',
      leave: () =>
        element.querySelector<HTMLElement>('ion-buttons ion-button').click(),
    },
    { way: 'the end of the wizard', leave: () => fixture.destroy() },
    { way: 'the app in the background', leave: () => platform.pause.next() },
    {
      way: 'its page is left for another',
      leave: () => fixture.componentInstance.rest(),
    },
  ]) {
    it(`is free after ${way}, with nothing stored and nothing sent`, async () => {
      await connected();
      leave();
      await advance(20_000);

      expect(move2.isFree).toBeTrue();
      expect(move2.connects).toBe(1);
      expect(move2.writes).toBe(0);
      expect(connection).not.toHaveBeenCalled();
    });
  }

  it('connects it again as the user comes back to the app', async () => {
    await connected();
    platform.pause.next();
    await go(60_000);
    platform.resume.next();
    await go(250);

    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
    expect(move2.connects).toBe(2);
  });

  it('connects it again on its page only, also where the app comes back before', async () => {
    await connected();
    fixture.componentInstance.rest();
    platform.pause.next();
    platform.resume.next();
    await go(1000);
    expect(move2.connects).toBe(1);

    fixture.componentInstance.comeBack();
    await go();
    await go(250);
    expect(shows('PREPARATION_MACHINE_CONNECTED')).toBeTrue();
    expect(move2.connects).toBe(2);
  });

  it('leaves the connection to a brew that has taken it over', async () => {
    await connected();
    const brew = move2.heldByBrew();
    await go(1000);
    move2.links.length = 0;
    fixture.componentInstance.rest();
    await go(1000);
    expect(move2.links).toEqual([]);
    move2.reportPressure(4);
    expect(brew.getPressure()).toBe(4);
    brew.destroy();
    expect(move2.isFree).toBeTrue();
  });
});
