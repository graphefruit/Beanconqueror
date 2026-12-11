import './load-first';

import { HttpClient } from '@angular/common/http';
import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { UILog } from '../../../services/uiLog';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import {
  encodeYmr1,
  sanremoProfileLink,
} from '../../../stores/sanremo/profile-share';
import { SanremoLibraryStore } from '../../../stores/sanremo/sanremo-library.store';
import {
  ownEntry,
  RECIPE,
  SanremoTestBed,
  setUpSanremo,
} from '../../../test-utils/sanremo-testing';
import { SanremoMachines } from '../sanremo-machines.service';
import { SanremoProfileLinks } from '../sanremo-profile-links.service';
import { SrImportSheetComponent } from '../sr-import-sheet.component';
import { SR_APPLY } from '../sr-sheet';

/** A DestroyRef whose callbacks the test runs. */
function lifetime() {
  const callbacks: (() => void)[] = [];
  const ref = {
    onDestroy: (callback: () => void) => {
      callbacks.push(callback);
      return () => undefined;
    },
  } as unknown as DestroyRef;
  return { ref, end: () => callbacks.splice(0).forEach((done) => done()) };
}

function preparation(uuid: string, type: string, url = 'http://you.test') {
  return {
    config: { uuid, unix_timestamp: 1 },
    name: 'Sanremo YOU',
    type: 'SANREMO_YOU',
    tools: [],
    attachments: [],
    connectedPreparationDevice: { type, url, customParams: {} },
  };
}

describe('SanremoMachines', () => {
  let machines: SanremoMachines;
  let connect: jasmine.Spy;
  let disconnect: jasmine.Spy;
  let detected: jasmine.Spy;
  let upload: jasmine.Spy;
  let entries: ReturnType<typeof signal<ReturnType<typeof preparation>[]>>;

  beforeEach(() => {
    jasmine.clock().install();
    connect = spyOn(
      SanremoYOUDevice.prototype,
      'connectToSocket',
    ).and.resolveTo(true);
    disconnect = spyOn(SanremoYOUDevice.prototype, 'disconnectSocket');
    // A device counts as connecting once connectToSocket ran on it.
    spyOn(SanremoYOUDevice.prototype, 'hasConnection').and.callFake(function (
      this: SanremoYOUDevice,
    ) {
      return connect.calls.all().some((call) => call.object === this);
    });
    detected = spyOn(
      SanremoYOUDevice.prototype,
      'isYoumodDetected',
    ).and.returnValue(false);
    upload = spyOn(
      SanremoYOUDevice.prototype,
      'uploadYoumodProfile',
    ).and.resolveTo();
    entries = signal([
      preparation('you', 'SANREMO_YOU'),
      preparation('other', 'XENIA'),
      preparation('no-address', 'SANREMO_YOU', ''),
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: {} },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
        },
        {
          provide: PreparationStore,
          useValue: { entries },
        },
      ],
    });
    machines = TestBed.inject(SanremoMachines);
  });

  afterEach(() => jasmine.clock().uninstall());

  it('has no machine for a method without a Sanremo YOU with an address', () => {
    expect(machines.use('other', lifetime().ref)).toBeUndefined();
    expect(machines.use('no-address', lifetime().ref)).toBeUndefined();
    expect(machines.use('unknown', lifetime().ref)).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  });

  it('follows the status and the YOUmod values of the socket', () => {
    const shot = spyOn(SanremoYOUDevice.prototype, 'getActualShotData');
    const seen = spyOn(SanremoYOUDevice.prototype, 'hasStatus').and.returnValue(
      false,
    );
    const youmod = spyOn(
      SanremoYOUDevice.prototype,
      'getYoumodState',
    ).and.returnValue({ detected: false });
    const machine = machines.use('you', lifetime().ref);

    expect(machine.telemetry()).toBeUndefined();
    seen.and.returnValue(true);
    shot.and.returnValue({
      status: 2,
      alarms: 0,
      warnings: 1,
      tempBoilerCoffe: 71.4,
      tempBolierServices: 96,
      pumpServicesPress: 87,
      groupStatus: 0,
      statusPhase: 0,
    } as ReturnType<SanremoYOUDevice['getActualShotData']>);
    youmod.and.returnValue({
      detected: true,
      groupCelsius: 92.4,
      eco: 'ready',
    });
    jasmine.clock().tick(1000);

    expect(machine.telemetry()).toEqual({
      status: 2,
      alarms: 0,
      warnings: 1,
      coffeeCelsius: 71.4,
      steamCelsius: 96,
      steamBar: 0.87,
      brewing: false,
    });
    expect(machine.youmod()).toEqual({
      detected: true,
      groupCelsius: 92.4,
      eco: 'ready',
    });
    expect(machine.device).toBeInstanceOf(SanremoYOUDevice);
  });

  it('shares the scheduler it read among the screens of the machine', async () => {
    const scheduler = {
      enabled: true,
      slots: [null, null, null, null, null, null],
    };
    const read = spyOn(
      SanremoYOUDevice.prototype,
      'getScheduler',
    ).and.resolveTo(scheduler);
    const first = machines.use('you', lifetime().ref);
    const second = machines.use('you', lifetime().ref);

    expect(second.scheduler()).toBeUndefined();
    await first.readScheduler();

    expect(read).toHaveBeenCalledTimes(1);
    expect(second.scheduler()).toEqual(scheduler);
  });

  it('connects once for all screens and closes with the last one', async () => {
    const first = lifetime();
    const second = lifetime();
    const machine = machines.use('you', first.ref);
    machines.use('you', second.ref);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(machine.detected()).toBeFalse();
    detected.and.returnValue(true);
    jasmine.clock().tick(1000);
    expect(machine.detected()).toBeTrue();

    await machine.upload(RECIPE.profile, 11, {});
    expect(upload).toHaveBeenCalledOnceWith(RECIPE.profile, 11, {});

    first.end();
    expect(disconnect).not.toHaveBeenCalled();
    second.end();
    expect(disconnect).toHaveBeenCalledTimes(1);
    machines.use('you', lifetime().ref);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('connects to a new address anew and closes the old connection once given back', () => {
    const page = lifetime();
    const old = machines.use('you', page.ref);
    entries.update((list) => [
      preparation('you', 'SANREMO_YOU', 'http://new.test'),
      ...list.slice(1),
    ]);

    const fresh = machines.use('you', lifetime().ref);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(fresh.device).not.toBe(old.device);
    expect(disconnect).not.toHaveBeenCalled();

    old.release();
    old.release();
    page.end();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(disconnect.calls.mostRecent().object).toBe(old.device);
    expect(machines.use('you', lifetime().ref).device).toBe(fresh.device);
  });

  /** The connected machine of a brew, at the address it was opened with. */
  function brewMachine(url = 'http://you.test', open = true): SanremoYOUDevice {
    const held = Object.create(SanremoYOUDevice.prototype) as SanremoYOUDevice;
    spyOn(held, 'getConnectionURL').and.returnValue(url);
    held.hasConnection = jasmine
      .createSpy('hasConnection')
      .and.returnValue(open);
    spyOn(held, 'forgetStartedShot');
    return held;
  }

  it('connects the machine a brew holds without a socket once a screen joins it', () => {
    const held = brewMachine('http://you.test', false);
    machines.hold(held);
    expect(connect).not.toHaveBeenCalled();

    machines.use('you', lifetime().ref);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect.calls.mostRecent().object).toBe(held);
  });

  it('asks to reconnect only while a brew holds the machine', () => {
    const page = lifetime();
    const machine = machines.use('you', page.ref);

    const brew = machines.hold(brewMachine());
    expect(machine.device.askToReconnect).toBeTrue();
    brew.release();
    expect(machine.device.askToReconnect).toBeFalse();

    const held = brewMachine('http://you.test', false);
    page.end();
    const second = machines.hold(held);
    machines.use('you', lifetime().ref);
    second.release();
    expect(held.askToReconnect).toBeFalse();
  });

  it('forgets the program an earlier brew started when a brew takes the machine', () => {
    const machine = machines.use('you', lifetime().ref);
    const forget = spyOn(machine.device, 'forgetStartedShot');

    machines.hold(brewMachine());

    expect(forget).toHaveBeenCalledTimes(1);
  });

  it('lets its own connection retry quietly, since the screens show the state', () => {
    const machine = machines.use('you', lifetime().ref);

    expect(machine.device.askToReconnect).toBeFalse();
  });

  it('opens its own connection when the brew holds the machine at an old address', () => {
    machines.hold(brewMachine('http://old.test'));

    const machine = machines.use('you', lifetime().ref);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(machine.device.getConnectionURL()).toBe('http://you.test');
  });

  it('uses the machine the brew holds open instead of a second connection', async () => {
    const held = brewMachine();
    const brew = machines.hold(held);
    const screen = lifetime();

    expect(brew.device).toBe(held);
    const machine = machines.use('you', screen.ref);
    await machine.upload(RECIPE.profile, 11, {});

    expect(connect).not.toHaveBeenCalled();
    expect(upload.calls.mostRecent().object).toBe(held);
    machine.release();
    screen.end();
    // The brew keeps its connection.
    expect(disconnect).not.toHaveBeenCalled();

    brew.release();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(disconnect.calls.mostRecent().object).toBe(held);
    machines.use('you', lifetime().ref);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('lets the brew join the connection the machine page holds open', () => {
    const page = lifetime();
    const machine = machines.use('you', page.ref);

    const brew = machines.hold(brewMachine());

    expect(brew.device).toBe(machine.device);
    expect(connect).toHaveBeenCalledTimes(1);
    brew.release();
    brew.release();
    expect(disconnect).not.toHaveBeenCalled();
    page.end();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(disconnect.calls.mostRecent().object).toBe(machine.device);
  });

  it('keeps the connection for the screens when the brew that opened it leaves', () => {
    const held = brewMachine();
    const brew = machines.hold(held);
    const page = lifetime();
    const machine = machines.use('you', page.ref);

    brew.release();

    expect(disconnect).not.toHaveBeenCalled();
    expect(machine.device).toBe(held);
    page.end();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('shares one connection between two methods at the same address', () => {
    entries.update((list) => [...list, preparation('twin', 'SANREMO_YOU')]);
    const first = lifetime();
    const second = lifetime();

    const machine = machines.use('you', first.ref);
    const twin = machines.use('twin', second.ref);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(twin.device).toBe(machine.device);
    first.end();
    expect(disconnect).not.toHaveBeenCalled();
    second.end();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('closes and stops following the machine of a method that was removed', () => {
    const machine = machines.use('you', lifetime().ref);
    jasmine.clock().tick(1000);
    const polls = detected.calls.count();

    entries.update((list) => list.slice(1));
    jasmine.clock().tick(1000);
    jasmine.clock().tick(5000);

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(disconnect.calls.mostRecent().object).toBe(machine.device);
    expect(detected.calls.count()).toBe(polls);
    machine.release();
    expect(machines.use('you', lifetime().ref)).toBeUndefined();
  });

  it('keeps the machine of a running brew after its method moved to a new address', () => {
    spyOn(SanremoYOUDevice.prototype, 'getYoumodState').and.returnValue({
      detected: false,
    });
    spyOn(SanremoYOUDevice.prototype, 'hasStatus').and.returnValue(false);
    machines.hold(brewMachine('http://old.test'));

    jasmine.clock().tick(3000);

    expect(disconnect).not.toHaveBeenCalled();
  });
});

describe('SanremoProfileLinks', () => {
  let bed: SanremoTestBed;
  let links: SanremoProfileLinks;
  const link = sanremoProfileLink(
    encodeYmr1({ ...RECIPE, profile: { ...RECIPE.profile, pmax: 100 } }),
  );

  beforeEach(() => {
    bed = setUpSanremo();
    bed.store.profiles.set([ownEntry('own')]);
    links = TestBed.inject(SanremoProfileLinks);
  });

  it('shows the preview with the free name and saves only with Save', async () => {
    bed.modals.results.push({ role: SR_APPLY });

    expect(await links.open(link)).toBe('new');

    const props = bed.modals.propsOf(SrImportSheetComponent);
    expect(props.savedName).toBe('Blooming 18 g (2)');
    expect(props.source).toBe('link');
    expect(bed.commands.addRecipe).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ name: 'Blooming 18 g' }),
      { ceilingLoweredFrom: 100 },
    );
    expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
      '“Blooming 18 g (2)” saved',
      false,
    );
  });

  it('saves nothing when closed, or for a damaged link', async () => {
    expect(await links.open(link)).toBeUndefined();
    bed.modals.results.push({ role: SR_APPLY });
    expect(await links.open(link.slice(0, -2) + 'zz')).toBeUndefined();
    expect(bed.modals.created[1].htmlAttributes).toEqual({
      'aria-label': 'Link damaged',
    });
    expect(bed.commands.addRecipe).not.toHaveBeenCalled();

    bed.commands.addRecipe.and.resolveTo(undefined);
    bed.modals.results.push({ role: SR_APPLY });
    expect(
      await links.preview(
        {
          ok: true,
          recipe: RECIPE,
          ceilingLoweredFrom: null,
          controllerReset: false,
          problems: [],
        },
        'file',
      ),
    ).toBeUndefined();
    expect(bed.toast.showInfoToast).not.toHaveBeenCalled();
  });
});

describe('SanremoLibraryStore', () => {
  it('loads the shipped profiles once and names the built-in ones by slot', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
      ],
    });
    const library = TestBed.inject(SanremoLibraryStore);
    expect(library.profiles()).toBeUndefined();

    // The data chunk loads in its own time: a busy CI runner takes longer
    // than any fixed wait.
    while (!library.profiles()) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(library.profiles().length).toBe(56);
    expect(library.builtinNames()[0]).toBe('Damian LRv3');
    expect(library.builtinNames().length).toBe(11);
  });
});
