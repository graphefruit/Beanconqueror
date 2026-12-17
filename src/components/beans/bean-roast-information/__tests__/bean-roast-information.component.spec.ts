import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';
import { NEVER } from 'rxjs';

import { Bean } from '../../../../classes/bean/bean';
import { BluetoothScale } from '../../../../classes/devices/bluetoothDevice';
import { DatetimePopoverComponent } from '../../../../popover/datetime-popover/datetime-popover.component';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScaleSwitch } from '../../../../services/scale-switch.service';
import { roastTimeOfDay } from '../../../../stores/beans/bean-form-rules';
import { ingestBean, toLegacyBean } from '../../../../stores/beans/bean.store';
import { DeviceState } from '../../../../stores/devices/device-state';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { legacyRoastedBeanEntry } from '../../../../test-utils/legacy-bean-entries';
import { BeanRoastInformationComponent } from '../bean-roast-information.component';

describe('BeanRoastInformationComponent', () => {
  let component: BeanRoastInformationComponent;
  let fixture: ComponentFixture<BeanRoastInformationComponent>;
  let bean: Bean;
  let element: HTMLElement;
  let onDevice: boolean;
  let scale: { weight: number };
  let picked: { data?: { displayingTime?: string } };
  let modalCreate: jasmine.Spy;

  let forBeans: jasmine.Spy;
  beforeEach(() => {
    forBeans = jasmine.createSpy('forBeans');
    onDevice = false;
    scale = { weight: 0 };
    picked = {};
    modalCreate = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(picked),
      }),
    );

    TestBed.configureTestingModule({
      imports: [BeanRoastInformationComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: Platform,
          useValue: { is: () => onDevice, pause: NEVER, resume: NEVER },
        },
        { provide: ModalController, useValue: { create: modalCreate } },
        {
          provide: RoastingMachineStore,
          useValue: {
            entries: signal([
              { name: 'Aillio Bullet', config: { uuid: 'machine-1' } },
            ]),
          },
        },
        {
          provide: ScaleSwitch,
          useValue: { forBeans: forBeans },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScaleWeight: () => scale.weight,
          },
        },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    });
  });

  function roastedBean(): Bean {
    const roasted = new Bean();
    roasted.weight = 250;
    roasted.bean_roast_information.green_bean_weight = 300;
    roasted.bean_roast_information.roast_length = 610;
    roasted.bean_roast_information.roaster_machine = 'machine-1';
    return roasted;
  }

  async function open(start = roastedBean()): Promise<void> {
    bean = start;
    fixture = TestBed.createComponent(BeanRoastInformationComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', bean);
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  }

  function field(label: string): HTMLElement & { value?: unknown } {
    return Array.from(element.querySelectorAll('ion-input, ion-select')).find(
      (input) => (input as { label?: string }).label === label,
    ) as HTMLElement & { value?: unknown };
  }

  function click(): Event {
    return new Event('click');
  }

  it('asks for a scale to weigh on, which with two scales connects one', async () => {
    await open();

    expect(forBeans).toHaveBeenCalledTimes(1);
  });

  it('starts from the bean and leaves the fields nobody changed as they are', async () => {
    await open();
    const before = JSON.stringify(bean);

    expect(component.form.controls.green_bean_weight.value).toBe(300);
    expect(component.weight.value).toBe(250);
    expect(JSON.stringify(bean)).toBe(before);
  });

  it('writes the changed values into the roast information and the bean', async () => {
    await open();

    component.form.controls.drop_temperature.setValue(205);
    component.weight.setValue(240);

    expect(bean.bean_roast_information.drop_temperature).toBe(205);
    expect(bean.weight).toBe(240);
  });

  it('shows the weight loss and follows both weights', async () => {
    await open();
    const loss = field('ROASTING_SECTION.BEAN.WEIGHT_LOSS');
    // In the app language, through the one formatter of values.
    expect(loss.value).toBe('16.67\u00a0% (50\u00a0g)');

    component.weight.setValue(400);
    await fixture.whenStable();

    expect(loss.value).toBe('-');
  });

  it('names its fields for the screen reader in the order they are shown', async () => {
    await open();

    expect(
      Array.from(
        element.querySelectorAll('ion-input, ion-select'),
        (input) => (input as { label?: string }).label,
      ),
    ).toEqual([
      'ROASTING_SECTION.BEAN.DROP_TEMPERATURE',
      'ROASTING_SECTION.BEAN.ROAST_LENGTH',
      'ROASTING_SECTION.BEAN.ROASTER_MACHINE',
      'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
      'BEAN_DATA_WEIGHT_AFTER_ROASTING',
      'ROASTING_SECTION.BEAN.WEIGHT_LOSS',
      'ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE',
      'ROASTING_SECTION.BEAN.FIRST_CRACK_TEMPERATURE',
      'ROASTING_SECTION.BEAN.SECOND_CRACK_MINUTE',
      'ROASTING_SECTION.BEAN.SECOND_CRACK_TEMPERATURE',
      'ROASTING_SECTION.BEAN.OUTSIDE_TEMPERATURE',
      'ROASTING_SECTION.BEAN.HUMIDITY',
    ]);
  });

  it('shows the roasting machine by its name', async () => {
    await open();

    expect(
      (
        field('ROASTING_SECTION.BEAN.ROASTER_MACHINE') as {
          selectedText?: string;
        }
      ).selectedText,
    ).toBe('Aillio Bullet');
  });

  describe('the scale buttons', () => {
    it('show on a device once a scale is connected and take its weight', async () => {
      onDevice = true;
      await open();
      expect(element.querySelectorAll('ion-button').length).toBe(0);

      TestBed.inject(DeviceState).setScale({} as BluetoothScale);
      scale.weight = 312.5;
      await fixture.whenStable();
      const [green, roasted] = Array.from(
        element.querySelectorAll<HTMLElement>('ion-button'),
      );
      green.click();
      scale.weight = 260;
      roasted.click();

      expect(bean.bean_roast_information.green_bean_weight).toBe(312.5);
      expect(bean.weight).toBe(260);
    });

    it('hide on a device once the scale is disconnected', async () => {
      onDevice = true;
      const deviceState = TestBed.inject(DeviceState);
      deviceState.setScale({} as BluetoothScale);
      await open();
      expect(element.querySelectorAll('ion-button').length).toBe(2);

      deviceState.setScale(null);
      await fixture.whenStable();

      expect(element.querySelectorAll('ion-button').length).toBe(0);
    });

    it('always show in the browser, where no scale can connect', async () => {
      await open();

      expect(element.querySelectorAll('ion-button').length).toBe(2);
    });
  });

  describe('choosing a time', () => {
    it('opens the picker on the stored time and stores the chosen one in seconds', async () => {
      await open();
      picked = {
        data: { displayingTime: roastTimeOfDay(95, new Date()) },
      };

      await component.chooseTime(click(), 'first_crack_minute');

      const options = modalCreate.calls.mostRecent().args[0];
      expect(options.component).toBe(DatetimePopoverComponent);
      expect(options.componentProps.displayingTime).toBe(
        roastTimeOfDay(0, new Date()),
      );
      expect(bean.bean_roast_information.first_crack_minute).toBe(95);

      await component.chooseTime(click(), 'roast_length');
      expect(
        modalCreate.calls.mostRecent().args[0].componentProps.displayingTime,
      ).toBe(roastTimeOfDay(610, new Date()));
    });

    it('keeps the time when the picker is closed without one', async () => {
      await open();

      await component.chooseTime(click(), 'roast_length');

      expect(bean.bean_roast_information.roast_length).toBe(610);
    });

    it('opens the picker once for a tap that arrives twice', async () => {
      await open();

      await Promise.all([
        component.chooseTime(click(), 'second_crack_minute'),
        component.chooseTime(click(), 'second_crack_minute'),
      ]);

      expect(modalCreate).toHaveBeenCalledTimes(1);
    });
  });

  describe('with a roasted bean of older data', () => {
    /** Green bean weight and a temperature as text, null and missing values. */
    const legacy = () =>
      toLegacyBean(
        ingestBean(JSON.stringify(legacyRoastedBeanEntry('green-bean'))),
      );

    it('shows the values as stored and leaves them so until they are changed', async () => {
      await open(legacy());
      const before = JSON.stringify(bean);

      expect(component.form.controls.green_bean_weight.value).toBe(
        '300' as unknown as number,
      );
      expect(component.form.controls.humidity.value).toBeNull();
      expect(component.form.controls.roaster_machine.value).toBeNull();
      expect(component.form.controls.roast_length.value).toBe(0);
      // The bean reads a weight stored as text as a number.
      expect(component.weight.value).toBe(250);
      expect(field('ROASTING_SECTION.BEAN.WEIGHT_LOSS').value).toBe(
        '16.67\u00a0% (50\u00a0g)',
      );
      expect(JSON.stringify(bean)).toBe(before);
    });

    it('writes the changed weights into the bean and keeps the other values as stored', async () => {
      await open(legacy());

      component.form.controls.green_bean_weight.setValue(320);
      component.weight.setValue(260);
      await fixture.whenStable();

      expect(bean.bean_roast_information.green_bean_weight).toBe(320);
      expect(bean.weight).toBe(260);
      expect(bean.bean_roast_information.first_crack_temperature).toBe(
        '196' as unknown as number,
      );
      expect(bean.bean_roast_information.humidity).toBeNull();
      expect(field('ROASTING_SECTION.BEAN.WEIGHT_LOSS').value).toBe(
        '18.75\u00a0% (60\u00a0g)',
      );
    });
  });
});
