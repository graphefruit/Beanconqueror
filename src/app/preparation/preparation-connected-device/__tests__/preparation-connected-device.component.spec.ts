import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { BluetoothTypes } from '../../../../classes/devices/types';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { BluetoothDeviceChooserPopoverComponent } from '../../../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { turnOnMachineSettings } from '../../../../stores/preparations/preparation-device-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { PreparationConnectedDeviceComponent } from '../preparation-connected-device.component';

function storedMethod(
  type: PREPARATION_TYPES,
  device: Partial<IPreparation['connectedPreparationDevice']> = {},
): DeepReadonly<IPreparation> {
  const preparation = new Preparation();
  preparation.name = 'Espresso';
  preparation.type = type;
  preparation.config.uuid = 'espresso';
  Object.assign(preparation.connectedPreparationDevice, device);
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('PreparationConnectedDeviceComponent', () => {
  let dismiss: jasmine.Spy;
  let create: jasmine.Spy;
  let saveConnectedDevice: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showInfoToastBottom: jasmine.Spy;
  let getConnectedDevice: jasmine.Spy;
  let logError: jasmine.Spy;
  let updateSettings: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    create = jasmine.createSpy('create');
    saveConnectedDevice = jasmine
      .createSpy('saveConnectedDevice')
      .and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showInfoToastBottom = jasmine
      .createSpy('showInfoToastBottom')
      .and.resolveTo();
    getConnectedDevice = jasmine.createSpy('getConnectedDevice');
    logError = jasmine.createSpy('error');
    updateSettings = jasmine.createSpy('update').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [PreparationConnectedDeviceComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss, create } },
        { provide: PreparationCommands, useValue: { saveConnectedDevice } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIToast, useValue: { showInfoToastBottom } },
        { provide: UIPreparationHelper, useValue: { getConnectedDevice } },
        { provide: UILog, useValue: { error: logError } },
        { provide: SettingsStore, useValue: { update: updateSettings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(stored: DeepReadonly<IPreparation>) {
    const fixture = TestBed.createComponent(
      PreparationConnectedDeviceComponent,
    );
    fixture.componentRef.setInput('preparation', stored);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const url = () =>
      element.querySelector<HTMLIonInputElement>('ion-input')?.value;
    return { fixture, element, url, dialog: fixture.componentInstance };
  }

  function chooserCloses(data: unknown) {
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data }),
    });
  }

  it('names the dialog and offers a machine without a device its own machine', async () => {
    const stored = storedMethod(PREPARATION_TYPES.XENIA);
    const { element, dialog } = await render(stored);

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(en.PREPARATION_DEVICE_CONNECTION);
    expect(dialog.data.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.XENIA,
    );
    expect(element.querySelectorAll('ion-input').length).toBe(1);
    // Nothing is stored before a change, and the entry stays as it is.
    expect(saveConnectedDevice).not.toHaveBeenCalled();
    expect(stored.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.NONE,
    );
  });

  it('stores a new device with its address completed and shows it', async () => {
    const { fixture, dialog, url } = await render(
      storedMethod(PREPARATION_TYPES.PORTAFILTER),
    );
    expect(dialog.data.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.NONE,
    );

    dialog.data.connectedPreparationDevice.type = PreparationDeviceType.XENIA;
    await dialog.deviceTypeChanged();
    await fixture.whenStable();

    expect(saveConnectedDevice).toHaveBeenCalledOnceWith(dialog.data);
    expect(dialog.data.connectedPreparationDevice).toEqual(
      jasmine.objectContaining({
        type: PreparationDeviceType.XENIA,
        url: 'http://xenia.local',
      }),
    );
    expect(dialog.data.connectedPreparationDevice.customParams).toEqual(
      jasmine.objectContaining({ apiVersion: 'V2', residualLagTime: 1.35 }),
    );
    expect(url()).toBe('http://xenia.local');
    expect(updateSettings).toHaveBeenCalledOnceWith(turnOnMachineSettings);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('leaves the settings alone without a device', async () => {
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    dialog.data.connectedPreparationDevice.type = PreparationDeviceType.NONE;
    await dialog.deviceTypeChanged();

    expect(saveConnectedDevice).toHaveBeenCalledTimes(1);
    expect(dialog.data.connectedPreparationDevice.customParams).toEqual({});
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('reports once when the settings could not be stored', async () => {
    updateSettings.and.resolveTo(false);
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    await dialog.save();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('reports once when the connection could not be stored', async () => {
    saveConnectedDevice.and.resolveTo(false);
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    await dialog.save();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('stores the Bluetooth device chosen as it is', async () => {
    const { fixture, element, dialog } = await render(
      storedMethod(PREPARATION_TYPES.MOVE2, { url: ' kept ' }),
    );
    chooserCloses({ device: { id: 'AA:BB', name: 'MOVE2 1234' } });

    await dialog.searchMachineDevice();
    await fixture.whenStable();

    expect(create).toHaveBeenCalledOnceWith({
      component: BluetoothDeviceChooserPopoverComponent,
      id: BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
      componentProps: { bluetoothTypeSearch: BluetoothTypes.MACHINE },
    });
    expect(saveConnectedDevice).toHaveBeenCalledOnceWith(dialog.data);
    expect(dialog.data.connectedPreparationDevice).toEqual(
      jasmine.objectContaining({
        bluetoothId: 'AA:BB',
        bluetoothName: 'MOVE2 1234',
        url: ' kept ',
      }),
    );
    expect(element.textContent).toContain('MOVE2 1234');

    await dialog.disconnectMachineDevice();

    expect(saveConnectedDevice).toHaveBeenCalledTimes(2);
    expect(dialog.data.connectedPreparationDevice.bluetoothId).toBe('');
    expect(dialog.data.connectedPreparationDevice.bluetoothName).toBe('');
  });

  it('stores nothing when no Bluetooth device was chosen', async () => {
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.MOVE2));
    chooserCloses(undefined);

    await dialog.searchMachineDevice();

    expect(saveConnectedDevice).not.toHaveBeenCalled();
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('reports a Bluetooth search that could not be started', async () => {
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.MOVE2));
    create.and.rejectWith(new Error('No Bluetooth'));

    await dialog.searchMachineDevice();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.CONNECTION.SEARCH_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(logError).toHaveBeenCalled();
    expect(saveConnectedDevice).not.toHaveBeenCalled();
  });

  it('tells whether the machine could be reached', async () => {
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));
    const deviceConnected = jasmine
      .createSpy('deviceConnected')
      .and.resolveTo(true);
    getConnectedDevice.and.returnValue({ deviceConnected });

    await dialog.checkURL();

    expect(getConnectedDevice).toHaveBeenCalledOnceWith(dialog.data);
    expect(showInfoToastBottom).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.CONNECTION.SUCCESFULLY',
    );

    deviceConnected.and.rejectWith(new Error('timeout'));
    await dialog.checkURL();
    getConnectedDevice.and.throwError('broken');
    await dialog.checkURL();

    expect(showMessage.calls.allArgs()).toEqual([
      [
        'PREPARATION_DEVICE.CONNECTION.UNSUCCESFULLY',
        undefined,
        undefined,
        true,
      ],
      [
        'PREPARATION_DEVICE.CONNECTION.UNSUCCESFULLY',
        undefined,
        undefined,
        true,
      ],
    ]);
    expect(showInfoToastBottom).toHaveBeenCalledTimes(1);
  });

  it('checks nothing without an address', async () => {
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));
    getConnectedDevice.and.returnValue(null);

    await dialog.checkURL();

    expect(showMessage).not.toHaveBeenCalled();
    expect(showInfoToastBottom).not.toHaveBeenCalled();
  });

  it('formats the pin of a range and closes itself', async () => {
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    expect(dialog.pinFormatter(1.256)).toBe('1.26');
    expect(dialog.pinFormatter(Number.NaN)).toBe('0');

    await dialog.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      PreparationConnectedDeviceComponent.COMPONENT_ID,
    );
  });

  it('closes only after a save started before has been stored', async () => {
    let stored: (value: boolean) => void = () => undefined;
    saveConnectedDevice.and.returnValue(
      new Promise<boolean>((resolve) => (stored = resolve)),
    );
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    // A blur on the address saves while the close button is tapped.
    const saving = dialog.save();
    const closing = dialog.dismiss();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(saveConnectedDevice).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();

    stored(true);
    await saving;
    await closing;

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('still closes after a save that failed', async () => {
    saveConnectedDevice.and.resolveTo(false);
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    void dialog.save();
    await dialog.dismiss();

    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('still closes after a save that threw', async () => {
    saveConnectedDevice.and.rejectWith(new Error('broken'));
    const { dialog } = await render(storedMethod(PREPARATION_TYPES.XENIA));

    await expectAsync(dialog.save()).toBeRejectedWithError('broken');
    await dialog.dismiss();

    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
