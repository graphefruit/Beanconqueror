import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { IonModalToken, ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { MachineLink } from '../../../../services/machine-link.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIToast } from '../../../../services/uiToast';
import { BaristamodeBrewStore } from '../../../../stores/baristamode/baristamode-brew.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationActionRunner } from '../../../../stores/preparations/preparation-action-runner';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SanremoLibraryStore } from '../../../../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { MachineAddressSheetComponent } from '../machine-address-sheet.component';
import { MachineDisconnectSheetComponent } from '../machine-disconnect-sheet.component';
import { MachineSearchSheetComponent } from '../machine-search-sheet.component';
import { SHEET_DONE } from '../machine-sheet';
import { MachineStopSheetComponent } from '../machine-stop-sheet.component';
import { MachineTestSheetComponent } from '../machine-test-sheet.component';
import { MachineWrites } from '../machine-writes';
import { MachinePage } from '../machine.page';
import { MachineSanremoSectionComponent } from '../sections/sanremo-section.component';

function method(
  type: PreparationDeviceType,
  customParams: Record<string, unknown> = {},
): DeepReadonly<IPreparation> {
  const preparation = new Preparation();
  preparation.name = 'Espresso';
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type = type;
  preparation.connectedPreparationDevice.url = 'http://10.0.0.2';
  preparation.connectedPreparationDevice.customParams = customParams;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

/** The device the last connection write makes of the one the method had. */
function written(writes: jasmine.SpyObj<MachineWrites>) {
  const [preparation, change] = writes.connection.calls.mostRecent().args;
  return change(
    JSON.parse(
      JSON.stringify(preparation.connectedPreparationDevice),
    ) as IConnectedPreparationDevice,
  );
}

describe('MachinePage', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  let link: jasmine.SpyObj<MachineLink>;
  let writes: jasmine.SpyObj<MachineWrites>;
  let create: jasmine.Spy;
  let sheetAnswer: { data?: unknown; role?: string };
  let navigateBack: jasmine.Spy;
  let navigateForward: jasmine.Spy;
  let showInfoToast: jasmine.Spy;

  function setup(
    preparation: DeepReadonly<IPreparation>,
    providers: unknown[] = [],
  ): { fixture: ComponentFixture<MachinePage>; element: HTMLElement } {
    entries.set([preparation]);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', [
      'readPower',
      'switchPower',
      'profileCount',
      'allowed',
    ]);
    link.allowed.and.resolveTo(true);
    link.readPower.and.resolveTo('off');
    link.switchPower.and.resolveTo(true);
    link.profileCount.and.resolveTo(40);
    writes = jasmine.createSpyObj<MachineWrites>('MachineWrites', [
      'connection',
      'disconnect',
      'param',
      'stop',
    ]);
    writes.connection.and.resolveTo(true);
    writes.disconnect.and.resolveTo(true);
    writes.param.and.resolveTo(true);
    writes.stop.and.resolveTo();
    sheetAnswer = {};
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(sheetAnswer),
      }),
    );
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: PreparationStore, useValue: { entries } },
        // No machine to ask: the Sanremo section shows what is kept on the phone.
        { provide: SanremoMachines, useValue: { use: () => undefined } },
        { provide: MachineLink, useValue: link },
        { provide: MachineWrites, useValue: writes },
        { provide: ModalController, useValue: { create } },
        { provide: NavController, useValue: { navigateBack, navigateForward } },
        { provide: SanremoLibraryStore, useValue: { profiles: () => [] } },
        { provide: SanremoProfileStore, useValue: { profiles: () => [] } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: BaristamodeBrewStore, useValue: { entries: () => [] } },
        // The menu of the method, which asks and switches the machine.
        { provide: BrewUsageStore, useValue: {} },
        { provide: PreparationActionRunner, useValue: {} },
        { provide: UIPreparationHelper, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: UIImage, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ uuid: 'm1' }) },
          },
        },
        ...(providers as never[]),
      ],
    });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(MachinePage);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  async function settle(fixture: ComponentFixture<MachinePage>) {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function buttonNamed(element: HTMLElement, text: string): HTMLButtonElement {
    return [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === text,
    );
  }

  it('heads the page with the machine, its method and the way back', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.XENIA));
    await settle(fixture);

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      'PREPARATION_DEVICE.TYPE.XENIA',
    );
    // The bar names the way back with the method, as every subpage does.
    const backButton = element.querySelector<HTMLButtonElement>(
      'app-sr-page-head button.back',
    );
    expect(backButton.getAttribute('aria-label')).toBe(
      'SANREMO_PROFILE_BACK_TO',
    );
    expect(backButton.textContent?.trim()).toBe('Espresso');
    expect(element.querySelector('.m-sub')?.textContent?.trim()).toBe(
      'PREPARATION_MACHINE_SUBTITLE',
    );
    expect(element.querySelector('section')?.getAttribute('aria-label')).toBe(
      'PREPARATION_MACHINE_DEVICES',
    );
    expect(element.querySelector('.last')?.textContent?.trim()).toBe(
      'PREPARATION_MACHINE_THIS_DEVICE',
    );

    // Up to the method, also after the start view opened the page without
    // a page before it.
    backButton.click();
    expect(navigateBack).toHaveBeenCalledWith([
      '/home/profile/preparations',
      'm1',
    ]);
  });

  it('keeps from the machine without access to the Wi-Fi, and goes on after the settings', async () => {
    const network = { needed: true, openSettings: () => Promise.resolve() };
    const openSettings = spyOn(network, 'openSettings').and.callThrough();
    const { fixture, element } = setup(method(PreparationDeviceType.XENIA), [
      { provide: LocalNetworkAccess, useValue: network },
    ]);
    // While the question is open, no section may talk to the machine.
    expect(element.querySelector('app-machine-xenia-section')).toBeNull();
    link.allowed.and.resolveTo(false);
    await fixture.componentInstance['readPower']();
    fixture.detectChanges();

    expect(element.querySelector('app-machine-problem h3')?.textContent).toBe(
      'LOCAL_NETWORK_REFUSED_TITLE',
    );
    expect(element.querySelector('app-machine-xenia-section')).toBeNull();

    link.allowed.and.resolveTo(true);
    buttonNamed(element, 'SCAN_OPEN_SETTINGS').click();
    await settle(fixture);
    await settle(fixture);

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(element.querySelector('app-machine-problem')).toBeNull();
    expect(element.querySelector('app-machine-xenia-section')).not.toBeNull();
  });

  for (const [sheet, button] of [
    ['test', 'PREPARATION_MACHINE_TEST'],
    ['cancelled address', 'PREPARATION_MACHINE_ADDRESS'],
  ]) {
    it(`goes on once the user allowed the Wi-Fi in the ${sheet} sheet`, async () => {
      const { fixture, element } = setup(method(PreparationDeviceType.XENIA), [
        { provide: LocalNetworkAccess, useValue: { needed: true } },
      ]);
      link.allowed.and.resolveTo(false);
      await fixture.componentInstance['readPower']();
      fixture.detectChanges();
      expect(element.querySelector('app-machine-problem')).not.toBeNull();

      link.allowed.and.resolveTo(true);
      [...element.querySelectorAll<HTMLButtonElement>('button')]
        .find((entry) => entry.textContent?.trim().startsWith(button))
        .click();
      await settle(fixture);
      await settle(fixture);

      expect(create).toHaveBeenCalledTimes(1);
      expect(element.querySelector('app-machine-problem')).toBeNull();
      expect(element.querySelector('app-machine-xenia-section')).not.toBeNull();
    });
  }

  it('leads back to the list when the method is not there', async () => {
    const other = {
      ...method(PreparationDeviceType.XENIA),
      config: { uuid: 'm2' },
    };
    const { fixture, element } = setup(other as DeepReadonly<IPreparation>);
    await settle(fixture);

    const backButton = element.querySelector<HTMLButtonElement>('.bar .icon');
    expect(backButton.getAttribute('aria-label')).toBe('BACK');
    backButton.click();
    expect(navigateBack).toHaveBeenCalledWith('/home/profile/preparations');
  });

  it('leads back to the list once the method is deleted', async () => {
    const { fixture } = setup(method(PreparationDeviceType.XENIA));
    await settle(fixture);

    entries.set([]);
    await settle(fixture);
    expect(navigateBack).toHaveBeenCalledWith('/home/profile/preparations');
  });

  it('turns a machine in standby on and asks it again', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU),
    );
    await settle(fixture);
    const act = element.querySelector<HTMLButtonElement>(
      'app-device-row button',
    );
    expect(act.textContent?.trim()).toBe('MACHINE_POWER_ON');

    link.readPower.and.resolveTo('on');
    act.click();
    await settle(fixture);

    expect(link.switchPower.calls.mostRecent().args[1]).toBe('on');
    expect(showInfoToast).toHaveBeenCalledWith(
      'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    );
    expect(
      element.querySelector('app-device-row button')?.textContent?.trim(),
    ).toBe('MACHINE_POWER_STANDBY');
  });

  it('says what to check when a Sanremo does not answer, and finds it again in the Wi-Fi', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU, { residualLagTimeP1: 1.1 }),
    );
    link.readPower.and.resolveTo('offline');
    await settle(fixture);
    element.querySelector<HTMLButtonElement>('app-device-row button').click();
    await settle(fixture);

    const problem = element.querySelector('app-machine-problem');
    expect(problem?.querySelector('h3')?.textContent).toBe(
      'SANREMO_MACHINE_AWAY_TITLE',
    );
    expect(problem?.querySelector('p')?.textContent).toBe(
      'SANREMO_MACHINE_AWAY_CHECK',
    );

    sheetAnswer = { data: 'http://10.0.0.57', role: SHEET_DONE };
    link.readPower.and.resolveTo('on');
    problem.querySelector<HTMLButtonElement>('button').click();
    await settle(fixture);

    expect(create.calls.mostRecent().args[0].component).toBe(
      MachineSearchSheetComponent,
    );
    // Only the address changes: the learned lags stay with the machine.
    const device = written(writes);
    expect(device.url).toBe('http://10.0.0.57');
    expect(device.customParams).toEqual(
      jasmine.objectContaining({ residualLagTimeP1: 1.1 }),
    );
    expect(element.querySelector('app-machine-problem')).toBeNull();
  });

  it('finds a Meticulous that does not answer again in the Wi-Fi', async () => {
    const known = method(PreparationDeviceType.METICULOUS);
    const { fixture, element } = setup(known);
    await settle(fixture);
    expect(element.querySelector('app-machine-problem')).toBeNull();
    link.profileCount.and.resolveTo(undefined);
    element
      .querySelector<HTMLButtonElement>('app-machine-meticulous-section button')
      .click();
    await settle(fixture);
    const problem = element.querySelector('app-machine-problem');
    expect(problem?.querySelector('h3')?.textContent).toBe(
      'SANREMO_MACHINE_AWAY_TITLE',
    );

    sheetAnswer = { data: 'http://10.0.0.57', role: SHEET_DONE };
    link.profileCount.and.resolveTo(40);
    writes.connection.and.callFake(() => {
      entries.set([{ ...known, connectedPreparationDevice: written(writes) }]);
      return Promise.resolve(true);
    });
    problem.querySelector<HTMLButtonElement>('button').click();
    await settle(fixture);

    expect(create.calls.mostRecent().args[0].component).toBe(
      MachineSearchSheetComponent,
    );
    expect(written(writes).url).toBe('http://10.0.0.57');
    expect(link.profileCount.calls.count()).toBe(3);
    expect(element.querySelector('app-machine-problem')).toBeNull();
  });

  it('asks a Meticulous again that is found at the address it had', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.METICULOUS),
    );
    await settle(fixture);
    link.profileCount.and.resolveTo(undefined);
    element
      .querySelector<HTMLButtonElement>('app-machine-meticulous-section button')
      .click();
    await settle(fixture);

    sheetAnswer = { data: 'http://10.0.0.2', role: SHEET_DONE };
    link.profileCount.and.resolveTo(40);
    element
      .querySelector<HTMLButtonElement>('app-machine-problem button')
      .click();
    await settle(fixture);
    await settle(fixture);

    expect(element.querySelector('app-machine-problem')).toBeNull();
  });

  it('asks the machine again once the Sanremo part reaches it', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU),
    );
    link.readPower.and.resolveTo('offline');
    await settle(fixture);
    element.querySelector<HTMLButtonElement>('app-device-row button').click();
    await settle(fixture);
    expect(element.querySelector('app-machine-problem')).not.toBeNull();

    link.readPower.and.resolveTo('on');
    fixture.debugElement
      .query(By.directive(MachineSanremoSectionComponent))
      .componentInstance.reached.emit(true);
    await settle(fixture);

    expect(element.querySelector('app-machine-problem')).toBeNull();
  });

  it('offers no Wi-Fi search for a machine that answers', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU),
    );
    await settle(fixture);
    expect(element.querySelector('app-machine-problem')).toBeNull();
  });

  it('shows a machine without power control as saved, without a button', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.MOVE2));
    await settle(fixture);

    expect(link.readPower.calls.count()).toBe(0);
    expect(element.querySelector('app-device-row button')).toBeNull();
    // A Move 2 is reached over Bluetooth: no address.
    expect(buttonNamed(element, 'PREPARATION_MACHINE_ADDRESS')).toBeUndefined();
    // All a Move 2 has besides its connection is "Stop at weight".
    expect(element.querySelector('app-machine-stop-section')).not.toBeNull();
  });

  it('stores an address the sheet took and reads the machine again', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.GAGGIMATE));
    await settle(fixture);
    sheetAnswer = { data: 'http://10.0.0.9', role: SHEET_DONE };

    element.querySelector<HTMLButtonElement>('.m-navrow').click();
    await settle(fixture);

    expect(create.calls.mostRecent().args[0].component).toBe(
      MachineAddressSheetComponent,
    );
    expect(written(writes).url).toBe('http://10.0.0.9');
    expect(
      element.querySelector('app-machine-gaggimate-section'),
    ).not.toBeNull();
  });

  it('opens the test with what the machine reads', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.METICULOUS),
    );
    await settle(fixture);

    buttonNamed(element, 'PREPARATION_MACHINE_TEST').click();
    await settle(fixture);

    const options = create.calls.mostRecent().args[0];
    expect(options.component).toBe(MachineTestSheetComponent);
    expect(options.componentProps.reading).toBe('profiles');
    expect(
      element.querySelector('app-machine-meticulous-section'),
    ).not.toBeNull();
  });

  it('forgets the machine with Undo and leaves when it is gone', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.XENIA));
    await settle(fixture);
    sheetAnswer = { data: 'forget', role: SHEET_DONE };

    buttonNamed(element, 'DISCONNECT').click();
    await settle(fixture);

    expect(create.calls.mostRecent().args[0].component).toBe(
      MachineDisconnectSheetComponent,
    );
    expect(writes.disconnect.calls.mostRecent().args[1]).toBeTrue();
    expect(writes.disconnect.calls.mostRecent().args[2].key).toBe(
      'PREPARATION_MACHINE_FORGOTTEN_UNDO',
    );

    entries.set([method(PreparationDeviceType.NONE)]);
    await settle(fixture);
    expect(navigateBack).toHaveBeenCalledWith([
      '/home/profile/preparations',
      'm1',
    ]);
  });

  it('leaves once, not again on each later change of the method', async () => {
    const { fixture } = setup(method(PreparationDeviceType.XENIA));
    await settle(fixture);

    entries.set([method(PreparationDeviceType.NONE)]);
    await settle(fixture);
    expect(navigateBack).toHaveBeenCalledTimes(1);

    entries.set([
      { ...method(PreparationDeviceType.NONE), name: 'Espresso renamed' },
    ]);
    await settle(fixture);
    expect(navigateBack).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when the disconnect sheet is closed', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.XENIA));
    await settle(fixture);

    buttonNamed(element, 'DISCONNECT').click();
    await settle(fixture);

    expect(writes.disconnect.calls.count()).toBe(0);
  });

  it('shows stop at weight of the barista mode and of new brews apart', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU, {
        stopAtWeightP2: 40,
        residualLagTimeP2: 0.8,
      }),
    );
    await settle(fixture);

    const section = element.querySelector('app-machine-stop-section');
    expect(
      [...section.querySelectorAll('h3')].map((title) => title.textContent),
    ).toEqual([
      'PREPARATION_MACHINE_STOP_BARISTA',
      'PREPARATION_MACHINE_STOP_BREW',
    ]);
    const cards = section.querySelectorAll('h3 + .m-card');
    const barista = cards[0].querySelectorAll<HTMLButtonElement>('.m-navrow');
    // Four programs; new brews also say what they start from.
    expect(barista.length).toBe(4);
    expect(cards[1].querySelectorAll('.m-navrow').length).toBe(5);
    expect(cards[1].querySelector('.m-value')?.textContent).toBe(
      'PREPARATION_MACHINE_STOP_START_LAST',
    );

    sheetAnswer = {
      data: { weight: 40, lag: 0.9, reset: true },
      role: SHEET_DONE,
    };
    barista[1].click();
    await settle(fixture);

    const options = create.calls.mostRecent().args[0];
    expect(options.component).toBe(MachineStopSheetComponent);
    expect(options.componentProps.entry.program).toBe('P2');
    expect(options.componentProps.entry.mode).toBe('barista');
    const [, entry, values, undo] = writes.stop.calls.mostRecent().args;
    expect(entry.weightParam).toBe('stopAtWeightP2');
    expect(values).toEqual(jasmine.objectContaining({ weight: 40, lag: 0.9 }));
    expect(undo.key).toBe('PREPARATION_MACHINE_LAG_RESET_UNDO');
  });

  it('stores what new brews start from', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.MOVE2));
    await settle(fixture);
    sheetAnswer = { data: 'fixed', role: 'choose' };

    element
      .querySelector<HTMLButtonElement>('app-machine-stop-section .m-navrow')
      .click();
    await settle(fixture);

    expect(writes.param.calls.mostRecent().args.slice(1)).toEqual([
      'stopWeightStart',
      'fixed',
    ]);
  });

  it('leads from a Sanremo YOU to the statistics of its barista mode', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU),
    );
    await settle(fixture);

    buttonNamed(
      element,
      'NAV_STATISTICS , PREPARATION_MACHINE_STOP_BARISTA',
    ).click();

    expect(navigateForward).toHaveBeenCalledWith('/baristamode/statistics');
  });

  it('closes the modal it is in', async () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const { fixture, element } = setup(method(PreparationDeviceType.XENIA), [
      { provide: IonModalToken, useValue: { dismiss } },
    ]);
    await settle(fixture);

    const close = element.querySelector<HTMLButtonElement>('.bar .icon');
    expect(close.getAttribute('aria-label')).toBe('CLOSE');
    close.click();
    expect(dismiss).toHaveBeenCalledWith(undefined, 'closed');
  });

  it('leaves the statistics to the tab of the barista mode it is over', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU),
      [{ provide: IonModalToken, useValue: { dismiss: () => undefined } }],
    );
    await settle(fixture);

    expect(element.textContent).not.toContain('STATISTICS');
  });
});
