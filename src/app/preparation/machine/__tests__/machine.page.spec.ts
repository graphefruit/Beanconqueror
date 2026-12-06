import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { IonModalToken, ModalController, NavController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../../services/machine-link.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../../services/uiToast';
import { BaristamodeBrewStore } from '../../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SanremoLibraryStore } from '../../../../stores/sanremo/sanremo-library.store';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { SanremoMachines } from '../../../sanremo/sanremo-machines.service';
import { MachineAddressSheetComponent } from '../machine-address-sheet.component';
import { MachineDisconnectSheetComponent } from '../machine-disconnect-sheet.component';
import { MachineLagSheetComponent } from '../machine-lag-sheet.component';
import { MachineSearchSheetComponent } from '../machine-search-sheet.component';
import { SHEET_DONE } from '../machine-sheet';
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

describe('MachinePage', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  let link: jasmine.SpyObj<MachineLink>;
  let writes: jasmine.SpyObj<MachineWrites>;
  let create: jasmine.Spy;
  let sheetAnswer: { data?: unknown; role?: string };
  let back: jasmine.Spy;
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
    ]);
    link.readPower.and.resolveTo('off');
    link.switchPower.and.resolveTo(true);
    link.profileCount.and.resolveTo(40);
    writes = jasmine.createSpyObj<MachineWrites>('MachineWrites', [
      'connection',
      'disconnect',
      'param',
      'lag',
      'resetLag',
    ]);
    writes.connection.and.resolveTo(true);
    writes.disconnect.and.resolveTo(true);
    writes.param.and.resolveTo(true);
    writes.resetLag.and.resolveTo();
    sheetAnswer = {};
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(sheetAnswer),
      }),
    );
    back = jasmine.createSpy('back');
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: PreparationStore, useValue: { entries } },
        // No machine to ask: the Sanremo section shows what is kept on the phone.
        { provide: SanremoMachines, useValue: { use: () => undefined } },
        { provide: MachineLink, useValue: link },
        { provide: MachineWrites, useValue: writes },
        { provide: ModalController, useValue: { create } },
        { provide: NavController, useValue: { back } },
        { provide: SanremoLibraryStore, useValue: { profiles: () => [] } },
        { provide: SanremoProfileStore, useValue: { profiles: () => [] } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: BaristamodeBrewStore, useValue: { entries: () => [] } },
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

    backButton.click();
    expect(back).toHaveBeenCalled();
  });

  it('keeps the way back when the method is not there', async () => {
    const other = {
      ...method(PreparationDeviceType.XENIA),
      config: { uuid: 'm2' },
    };
    const { fixture, element } = setup(other as DeepReadonly<IPreparation>);
    await settle(fixture);

    const backButton = element.querySelector<HTMLButtonElement>('.bar .icon');
    expect(backButton.getAttribute('aria-label')).toBe('BACK');
    backButton.click();
    expect(back).toHaveBeenCalled();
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
    const written = writes.connection.calls.mostRecent().args[1];
    expect(written.url).toBe('http://10.0.0.57');
    expect(written.customParams).toEqual(
      jasmine.objectContaining({ residualLagTimeP1: 1.1 }),
    );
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
    expect(element.querySelector('app-machine-move2-section')).not.toBeNull();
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
    expect(writes.connection.calls.mostRecent().args[1].url).toBe(
      'http://10.0.0.9',
    );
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
    expect(back).toHaveBeenCalled();
  });

  it('changes nothing when the disconnect sheet is closed', async () => {
    const { fixture, element } = setup(method(PreparationDeviceType.XENIA));
    await settle(fixture);

    buttonNamed(element, 'DISCONNECT').click();
    await settle(fixture);

    expect(writes.disconnect.calls.count()).toBe(0);
  });

  it('shows the lag of every Sanremo program and opens one in a sheet', async () => {
    const { fixture, element } = setup(
      method(PreparationDeviceType.SANREMO_YOU, { residualLagTimeP2: 0.8 }),
    );
    await settle(fixture);

    expect(element.querySelectorAll('app-lag-card').length).toBe(0);
    const lagTitle = [
      ...element.querySelectorAll('app-machine-sanremo-section h2'),
    ].find((title) =>
      title.textContent.includes('PREPARATION_MACHINE_LAG_PER_PROGRAM'),
    );
    const rows =
      lagTitle.nextElementSibling.querySelectorAll<HTMLButtonElement>(
        '.m-navrow',
      );
    // The four programs and the brew form.
    expect(rows.length).toBe(5);

    sheetAnswer = { data: 'reset', role: SHEET_DONE };
    rows[1].click();
    await settle(fixture);

    const options = create.calls.mostRecent().args[0];
    expect(options.component).toBe(MachineLagSheetComponent);
    expect(options.componentProps.stepper).toBeFalse();
    expect(writes.resetLag.calls.mostRecent().args[1]).toBe(
      'residualLagTimeP2',
    );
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
});
