import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly, freezeInDev } from '../../../stores/core/read-only';
import { DeleteCommands } from '../../../stores/delete-commands';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import {
  ActionsPopoverComponent,
  PopoverAction,
  PopoverItem,
} from '../../actions-popover/actions-popover.component';
import { PreparationInformationCardComponent } from '../preparation-information-card.component';

function storedBrew(fields: Partial<IBrew>): object {
  const brew = new Brew();
  Object.assign(brew, fields);
  return JSON.parse(JSON.stringify(brew)) as object;
}

/** The brews as `UIBrewStorage` hands them out: stored form and instances. */
class BrewStorageFake {
  public readonly events = new Subject<unknown>();
  private instances: Brew[] = [];

  public constructor(public stored: object[]) {}

  public getRawEntries(): readonly unknown[] {
    return this.stored;
  }

  public getAllEntries(): Brew[] {
    if (this.instances.length <= 0) {
      this.instances = this.stored.map((entry) => {
        const brew = new Brew();
        brew.initializeByObject(entry as IBrew);
        return brew;
      });
    }
    return this.instances;
  }

  public attachOnEvent() {
    return this.events.asObservable();
  }

  public storageReady(): Promise<void> {
    return Promise.resolve();
  }

  public isRead(): boolean {
    return true;
  }

  public change(stored: object[]): void {
    this.stored = stored;
    this.instances = [];
    this.events.next({ type: 'UPDATE' });
  }
}

describe('PreparationInformationCardComponent - what the brews add up to', () => {
  const p1 = { method_of_preparation: 'p1' };
  const stored = [
    storedBrew({ ...p1, bean: 'b1', grind_weight: 0.1, brew_quantity: 250 }),
    storedBrew({ method_of_preparation: 'p2', bean: 'b3', grind_weight: 50 }),
    // The beverage quantity counts where there is one.
    storedBrew({
      ...p1,
      bean: 'b2',
      grind_weight: 0.2,
      brew_quantity: 300,
      brew_beverage_quantity: 36.4,
    }),
    storedBrew({ ...p1, bean: 'b1', grind_weight: 17.555, brew_quantity: 41 }),
    // Fields missing, as in brews of older versions.
    { method_of_preparation: 'p3', bean: 'b1' },
    { method_of_preparation: 'p3' },
  ];
  let brews: BrewStorageFake;

  function card(uuid: string): PreparationInformationCardComponent {
    const fixture = TestBed.createComponent(
      PreparationInformationCardComponent,
    );
    const preparation = new Preparation();
    preparation.config.uuid = uuid;
    fixture.componentRef.setInput('preparation', preparation);
    return fixture.componentInstance;
  }

  function shown(component: PreparationInformationCardComponent) {
    return {
      brews: component.brewsCount(),
      weight: component.weightCount(),
      drunk: component.drunkenQuantity(),
      beans: component.beansCount(),
    };
  }

  beforeEach(() => {
    brews = new BrewStorageFake(stored);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: UIBrewStorage, useValue: brews },
        {
          provide: UIHelper,
          useValue: {
            toFixedIfNecessary: (value: number, digits: number) =>
              UIHelper.prototype.toFixedIfNecessary(value, digits),
          },
        },
        { provide: UISettingsStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: PreparationCommands, useValue: {} },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        { provide: UIImage, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: HttpClient, useValue: {} },
      ],
    });
  });

  it('shows count, weight, quantity and beans of a method with brews', () => {
    expect(shown(card('p1'))).toEqual({
      brews: 3,
      weight: 17.86,
      drunk: 0.33,
      beans: 2,
    });
  });

  it('counts brews of older versions', () => {
    expect(shown(card('p3'))).toEqual({
      brews: 2,
      weight: 0,
      drunk: 0,
      beans: 2,
    });
  });

  it('shows zeros for a method without brews', () => {
    expect(shown(card('unused'))).toEqual({
      brews: 0,
      weight: 0,
      drunk: 0,
      beans: 0,
    });
  });

  it('goes through the brews once for all cards, without building brew instances', () => {
    const many = Array.from({ length: 3000 }, (_, i) =>
      storedBrew({
        method_of_preparation: `p${i % 3}`,
        bean: `b${i}`,
        brew_quantity: 100,
      }),
    );
    brews.change(many);
    const read = spyOn(brews, 'getRawEntries').and.callThrough();
    const instances = spyOn(brews, 'getAllEntries').and.callThrough();

    const cards = ['p0', 'p1', 'p2'].map((uuid) => shown(card(uuid)));

    expect(cards.map((c) => c.beans)).toEqual([1000, 1000, 1000]);
    expect(cards.map((c) => c.drunk)).toEqual([100, 100, 100]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(instances).not.toHaveBeenCalled();
  });

  it('follows the brews', () => {
    const component = card('p2');
    expect(component.brewsCount()).toBe(1);

    brews.change([...stored, storedBrew({ method_of_preparation: 'p2' })]);

    expect(component.brewsCount()).toBe(2);
  });
});

describe('PreparationInformationCardComponent - actions on a stored method', () => {
  let entry: DeepReadonly<IPreparation>;
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let commands: jasmine.SpyObj<PreparationCommands>;
  let copy: Preparation;
  let image: jasmine.SpyObj<UIImage>;
  let showInfoToast: jasmine.Spy;
  let modal: { present: jasmine.Spy; onWillDismiss: jasmine.Spy };
  let modalController: { create: jasmine.Spy };
  let showBrews: jasmine.Spy;
  let logError: jasmine.Spy;

  function stored(fields: Partial<IPreparation>): DeepReadonly<IPreparation> {
    const preparation = new Preparation();
    preparation.name = 'V60 at home';
    preparation.type = PREPARATION_TYPES.V60;
    preparation.config.uuid = 'p1';
    Object.assign(preparation, fields);
    // Store entries are frozen in dev mode.
    return freezeInDev(JSON.parse(JSON.stringify(preparation)) as IPreparation);
  }

  function render(preparation = entry) {
    const fixture = TestBed.createComponent(
      PreparationInformationCardComponent,
    );
    fixture.componentRef.setInput('preparation', preparation);
    fixture.detectChanges();
    return fixture;
  }

  function changeableCopy(value: unknown): Preparation {
    expect(value).toBeInstanceOf(Preparation);
    expect(value).not.toBe(entry);
    const copy = value as Preparation;
    expect(copy.name).toBe('V60 at home');
    expect(Object.isFrozen(copy.attachments)).toBeFalse();
    return copy;
  }

  beforeEach(() => {
    entry = stored({ attachments: ['photo.jpg'] });
    helper = jasmine.createSpyObj<UIPreparationHelper>('UIPreparationHelper', [
      'editPreparation',
      'detailPreparation',
      'copyPreparation',
      'connectDevice',
    ]);
    copy = new Preparation();
    helper.copyPreparation.and.returnValue(copy);
    commands = jasmine.createSpyObj<PreparationCommands>(
      'PreparationCommands',
      ['add', 'archive'],
    );
    commands.add.and.resolveTo('p2');
    commands.archive.and.resolveTo(true);
    image = jasmine.createSpyObj<UIImage>('UIImage', ['viewPhotos']);
    showInfoToast = jasmine.createSpy('showInfoToast');
    modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({}),
    };
    modalController = {
      create: jasmine.createSpy('create').and.resolveTo(modal),
    };
    showBrews = jasmine.createSpy('showAssociatedBrews').and.resolveTo();
    logError = jasmine.createSpy('error');
    const settings = new Settings();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: UIPreparationHelper, useValue: helper },
        { provide: PreparationCommands, useValue: commands },
        { provide: UIImage, useValue: image },
        { provide: UIToast, useValue: { showInfoToast } },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => settings,
            saveSettings: () => Promise.resolve(true),
          },
        },
        { provide: UIBrewStorage, useValue: new BrewStorageFake([]) },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UIHelper,
          useValue: { toFixedIfNecessary: (value: number) => value },
        },
        { provide: ModalController, useValue: modalController },
        { provide: UIAlert, useValue: {} },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews: showBrews } },
        { provide: HttpClient, useValue: {} },
        { provide: UILog, useValue: { error: logError } },
      ],
    });
  });

  it('shows the name as a heading, the type icon without photos and the marks', () => {
    const fixture = render(
      stored({
        use_custom_parameters: true,
        connectedPreparationDevice: {
          type: 'XENIA',
          url: 'http://xenia',
          customParams: {},
        } as never,
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(
      element
        .querySelector('[role="heading"][aria-level="2"]')
        ?.textContent?.trim(),
    ).toBe('V60 at home');
    expect(
      element.querySelector('[role="heading"] ion-icon[name="wifi-outline"]'),
    ).not.toBeNull();
    expect(element.textContent).toContain('PREPARATION_PARAMETERS_CUSTOMIZED');
    expect(
      [...element.querySelectorAll<HTMLIonIconElement>('ion-icon')].map(
        (icon) => icon.name,
      ),
    ).toContain('beanconqueror-preparation-v60');
    expect(element.querySelector('async-image')).toBeNull();

    fixture.componentRef.setInput('preparation', stored({}));
    fixture.detectChanges();
    expect(element.querySelector('ion-icon[name="wifi-outline"]')).toBeNull();
    expect(element.textContent).not.toContain(
      'PREPARATION_PARAMETERS_CUSTOMIZED',
    );
  });

  it('opens the details, the edit form, the device connection and the custom parameters with the entry and hands the photos a changeable copy', async () => {
    const component = render().componentInstance;

    await component.detail();
    await component.editPreparation();
    await component.connectDevice();
    await component.showPhoto(new Event('click'));
    await component.customParameters();

    expect(helper.detailPreparation.calls.allArgs()).toEqual([[entry]]);
    expect(helper.editPreparation.calls.allArgs()).toEqual([[entry]]);
    expect(helper.connectDevice.calls.allArgs()).toEqual([[entry]]);
    changeableCopy(image.viewPhotos.calls.mostRecent().args[0]);
    const { componentProps } = modalController.create.calls.mostRecent()
      .args[0] as { componentProps: { preparation: unknown } };
    expect(componentProps.preparation).toBe(entry);
  });

  it('adds the copy of a changeable copy and tells of it', async () => {
    const component = render().componentInstance;

    await component.repeatPreparation();

    changeableCopy(helper.copyPreparation.calls.mostRecent().args[0]);
    expect(commands.add.calls.allArgs()).toEqual([[copy]]);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY',
    );
  });

  it('archives the method by its uuid', async () => {
    await render().componentInstance.archive();

    expect(commands.archive.calls.allArgs()).toEqual([['p1']]);
    expect(entry.finished).toBeFalse();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_PREPARATION_ARCHIVED_SUCCESSFULLY',
    );
  });

  it('offers the actions that fit the method and runs the chosen one', async () => {
    const offered: string[][] = [];
    const pick = spyOn(ActionsPopoverComponent, 'pick').and.callFake(
      (_controller, options) => {
        offered.push(
          options.items
            .filter(
              (item): item is PopoverAction =>
                item.itemType === 'action' &&
                (typeof item.visible === 'function'
                  ? item.visible()
                  : item.visible !== false),
            )
            .map((item) => item.role),
        );
        return Promise.resolve(PREPARATION_ACTION.EDIT);
      },
    );

    await render().componentInstance.showPreparationActions(new Event('click'));
    await render(
      stored({ type: PREPARATION_TYPES.PORTAFILTER, finished: true }),
    ).componentInstance.showPreparationActions(new Event('click'));

    expect(offered).toEqual([
      [
        PREPARATION_ACTION.DETAIL,
        PREPARATION_ACTION.CUSTOM_PARAMETERS,
        PREPARATION_ACTION.REPEAT,
        PREPARATION_ACTION.EDIT,
        PREPARATION_ACTION.SHOW_BREWS,
        PREPARATION_ACTION.ARCHIVE,
        PREPARATION_ACTION.PHOTO_GALLERY,
        PREPARATION_ACTION.DELETE,
      ],
      [
        PREPARATION_ACTION.DETAIL,
        PREPARATION_ACTION.CUSTOM_PARAMETERS,
        PREPARATION_ACTION.REPEAT,
        PREPARATION_ACTION.EDIT,
        PREPARATION_ACTION.SHOW_BREWS,
        PREPARATION_ACTION.CONNECT_DEVICE,
        PREPARATION_ACTION.DELETE,
      ],
    ]);
    expect(helper.editPreparation.calls.count()).toBe(2);

    pick.and.resolveTo(undefined);
    await render().componentInstance.showPreparationActions(new Event('click'));
    expect(helper.editPreparation.calls.count()).toBe(2);
  });

  it('runs each action of the menu', async () => {
    const component = render().componentInstance;
    const del = spyOn(component, 'deletePreparation').and.resolveTo();

    for (const action of [
      PREPARATION_ACTION.DETAIL,
      PREPARATION_ACTION.EDIT,
      PREPARATION_ACTION.REPEAT,
      PREPARATION_ACTION.ARCHIVE,
      PREPARATION_ACTION.PHOTO_GALLERY,
      PREPARATION_ACTION.CUSTOM_PARAMETERS,
      PREPARATION_ACTION.CONNECT_DEVICE,
      PREPARATION_ACTION.EDIT_DEVICE_CONNECTION,
      PREPARATION_ACTION.SHOW_BREWS,
      PREPARATION_ACTION.DELETE,
    ]) {
      await component.internalPreparationAction(action);
    }
    await component.show();
    await component.longPressEditPreparation(new Event('touchend'));

    expect(helper.detailPreparation.calls.count()).toBe(2);
    expect(helper.editPreparation.calls.count()).toBe(2);
    expect(commands.add.calls.count()).toBe(1);
    expect(helper.connectDevice.calls.count()).toBe(2);
    expect(commands.archive.calls.count()).toBe(1);
    expect(image.viewPhotos.calls.count()).toBe(1);
    expect(modalController.create.calls.count()).toBe(1);
    expect(showBrews.calls.allArgs()).toEqual([['p1', 'preparation']]);
    expect(del.calls.count()).toBe(1);
  });

  describe('with a machine that switches on and off', () => {
    const machine = (type: 'SANREMO_YOU' | 'XENIA', customParams = {}) =>
      stored({
        type: PREPARATION_TYPES[type],
        connectedPreparationDevice: {
          type,
          url: 'http://192.168.1.20',
          customParams,
        } as never,
      });

    let items: PopoverItem[];
    let close: (role: string | undefined) => void;

    /** The machine section of the open menu: its switches and the state it tells. */
    const section = () =>
      items
        .filter((item) =>
          typeof item.visible === 'function'
            ? item.visible()
            : item.visible !== false,
        )
        .map((item) =>
          item.itemType === 'action'
            ? item.role
            : item.itemType === 'status'
              ? item.translationKey()
              : item.itemType,
        )
        .slice(0, 4);

    function open(
      type: 'SANREMO_YOU' | 'XENIA',
      device: object | null,
      customParams = {},
    ) {
      spyOn(Preparation.prototype, 'getConnectedDevice').and.returnValue(
        device as PreparationDevice,
      );
      spyOn(ActionsPopoverComponent, 'pick').and.callFake((_c, options) => {
        items = options.items;
        return new Promise((resolve) => (close = resolve));
      });
      return render(
        machine(type, customParams),
      ).componentInstance.showPreparationActions(new Event('click'));
    }

    const answer = () => new Promise((resolve) => setTimeout(resolve));
    const checking = [
      'header',
      'MACHINE_POWER_CHECKING',
      'divider',
      PREPARATION_ACTION.DETAIL,
    ];
    const offline = [
      'header',
      'MACHINE_OFFLINE',
      'divider',
      PREPARATION_ACTION.DETAIL,
    ];

    for (const on of [true, false]) {
      it(`offers only the switch to turn a Sanremo ${on ? 'off' : 'on'} once it answers that it is ${on ? 'on' : 'off'}`, async () => {
        const shown = open('SANREMO_YOU', {
          deviceConnected: () => Promise.resolve(true),
          isTurnedOff: () => !on,
        });

        expect(section()).toEqual(checking);
        await answer();
        expect(section()).toEqual([
          'header',
          on ? 'MACHINE_IS_ON' : 'MACHINE_IS_OFF',
          on
            ? PREPARATION_ACTION.TURN_MACHINE_OFF
            : PREPARATION_ACTION.TURN_MACHINE_ON,
          'divider',
        ]);
        close(undefined);
        await shown;
      });
    }

    it('reads the state of a Xenia from its overview', async () => {
      const shown = open('XENIA', {
        getOverview: () => Promise.resolve({ MA_STATUS: 0 }),
      });

      await answer();
      expect(section()).toEqual([
        'header',
        'MACHINE_IS_OFF',
        PREPARATION_ACTION.TURN_MACHINE_ON,
        'divider',
      ]);
      close(undefined);
      await shown;
    });

    it('offers to turn a Xenia off while it runs a shot', async () => {
      const shown = open('XENIA', {
        getOverview: () => Promise.resolve({ MA_STATUS: 3 }),
      });

      await answer();
      expect(section()).toEqual([
        'header',
        'MACHINE_IS_ON',
        PREPARATION_ACTION.TURN_MACHINE_OFF,
        'divider',
      ]);
      close(undefined);
      await shown;
    });

    it('says a Xenia is offline when it cannot be reached', async () => {
      const shown = open('XENIA', {
        getOverview: () => Promise.reject(new Error('network down')),
      });

      await answer();
      expect(section()).toEqual(offline);
      close(undefined);
      await shown;
    });

    it('says the machine is offline when no device is set up', async () => {
      const shown = open('SANREMO_YOU', null);

      await answer();
      expect(section()).toEqual(offline);
      close(undefined);
      await shown;
    });

    it('does not ask a Xenia of the first API, which cannot switch', async () => {
      const getOverview = jasmine.createSpy('getOverview');
      const shown = open('XENIA', { getOverview }, { apiVersion: 'V1' });

      await answer();
      expect(getOverview).not.toHaveBeenCalled();
      expect(section()[0]).toBe(PREPARATION_ACTION.DETAIL);
      close(undefined);
      await shown;
    });

    it('offers no switch but says the machine is offline when it cannot be reached', async () => {
      const shown = open('SANREMO_YOU', {
        deviceConnected: () => Promise.reject(new Error('network down')),
      });

      await answer();
      expect(section()).toEqual(offline);
      close(undefined);
      await shown;
    });

    it('says the machine is offline when it does not answer in time', async () => {
      jasmine.clock().install();
      try {
        const shown = open('SANREMO_YOU', {
          deviceConnected: () => new Promise(() => undefined),
        });
        await Promise.resolve();

        jasmine.clock().tick(4999);
        await Promise.resolve();
        expect(section()).toEqual(checking);
        jasmine.clock().tick(1);
        for (let i = 0; i < 5; i++) {
          await Promise.resolve();
        }
        expect(section()).toEqual(offline);
        close(undefined);
        await shown;
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });

  it('reports a machine that could not be switched because the device failed', async () => {
    const failure = new Error('network down');
    const device = jasmine.createSpyObj<PreparationDevice>('device', [
      'turnOnMachine',
      'turnOffMachine',
    ]);
    device.turnOnMachine.and.rejectWith(failure);
    device.turnOffMachine.and.rejectWith(failure);
    spyOn(Preparation.prototype, 'getConnectedDevice').and.returnValue(device);
    const component = render().componentInstance;

    await component.internalPreparationAction(
      PREPARATION_ACTION.TURN_MACHINE_ON,
    );
    await component.internalPreparationAction(
      PREPARATION_ACTION.TURN_MACHINE_OFF,
    );

    expect(showInfoToast.calls.allArgs()).toEqual([
      ['TOAST_PREPARATION_MACHINE_TURNED_ON_UNSUCCESSFULLY'],
      ['TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY'],
    ]);
    expect(logError.calls.allArgs()).toEqual([
      ['Preparation - could not turn the machine on', failure],
      ['Preparation - could not turn the machine off', failure],
    ]);
  });

  it('reports a machine that could not be switched because no device is set up', async () => {
    spyOn(Preparation.prototype, 'getConnectedDevice').and.returnValue(null);
    const component = render().componentInstance;

    await component.turnOnMachine();

    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_PREPARATION_MACHINE_TURNED_ON_UNSUCCESSFULLY',
    );
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('tells whether the machine was switched', async () => {
    const device = jasmine.createSpyObj<PreparationDevice>('device', {
      turnOnMachine: Promise.resolve(true),
      turnOffMachine: Promise.resolve(false),
    });
    spyOn(Preparation.prototype, 'getConnectedDevice').and.returnValue(device);
    const component = render().componentInstance;

    await component.turnOnMachine();
    await component.turnOffMachine();

    expect(showInfoToast.calls.allArgs()).toEqual([
      ['TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY'],
      ['TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY'],
    ]);
    expect(logError).not.toHaveBeenCalled();
  });
});
