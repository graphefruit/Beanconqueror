import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Platform } from '@ionic/angular';
import { defineCustomElement as defineInput } from '@ionic/core/components/ion-input.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { BluetoothScale } from '../../../../classes/devices/bluetoothDevice';
import { Settings } from '../../../../classes/settings/settings';
import { TransformDateDirective } from '../../../../directive/transform-date';
import { BEAN_MIX_ENUM } from '../../../../enums/beans/mix';
import { ROASTS_ENUM } from '../../../../enums/beans/roasts';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { ScaleSwitch } from '../../../../services/scale-switch.service';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { rangePin } from '../../../../stores/core/number-text';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { FakeValuePickerPort } from '../../../../test-utils/fake-value-picker-port';
import { PhotoAddComponent } from '../../../photo-add/photo-add.component';
import { BeanGeneralInformationComponent } from '../bean-general-information.component';

describe('BeanGeneralInformationComponent', () => {
  let component: BeanGeneralInformationComponent;
  let fixture: ComponentFixture<BeanGeneralInformationComponent>;
  let settings: Settings;
  let valuePicker: FakeValuePickerPort;
  let onDevice: boolean;
  let weight: number;
  let storedBeans: ReturnType<typeof signal<readonly Partial<Bean>[]>>;

  let forBeans: jasmine.Spy;
  beforeEach(() => {
    forBeans = jasmine.createSpy('forBeans');
    // Only the fields a test shows play a part.
    settings = new Settings();
    for (const key of Object.keys(settings.bean_manage_parameters)) {
      if (typeof settings.bean_manage_parameters[key] === 'boolean') {
        settings.bean_manage_parameters[key] = false;
      }
    }
    settings.bean_manage_parameters.beanMix = true;
    valuePicker = new FakeValuePickerPort();
    onDevice = false;
    weight = 0;
    storedBeans = signal([]);

    TestBed.configureTestingModule({
      imports: [BeanGeneralInformationComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: VALUE_PICKER_PORT, useValue: valuePicker },
        { provide: Platform, useValue: { is: () => onDevice } },
        { provide: SettingsStore, useValue: { settings: () => settings } },
        { provide: BeanStore, useValue: { entries: storedBeans } },
        {
          provide: ScaleSwitch,
          useValue: { forBeans: forBeans },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: { getScaleWeight: () => weight },
        },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    })
      // The photos of a bean need the file system and play no part here.
      .overrideComponent(BeanGeneralInformationComponent, {
        remove: { imports: [PhotoAddComponent] },
      });
  });

  async function open(fields: Partial<Bean> = {}): Promise<HTMLElement> {
    const bean = Object.assign(new Bean(), fields);
    fixture = TestBed.createComponent(BeanGeneralInformationComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', bean);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function withVarieties(countries: string[]): Partial<Bean> {
    return {
      bean_information: countries.map(
        (country) => ({ country }) as IBeanInformation,
      ),
    };
  }

  /** Picks a mix and leaves the field the way ion-select reports it. */
  async function leaveMixField(beanMix?: string): Promise<void> {
    if (beanMix !== undefined) {
      component.form.controls.beanMix.setValue(beanMix as BEAN_MIX_ENUM);
    }
    (fixture.nativeElement as HTMLElement)
      .querySelector('ion-select[name="beanMix"]')
      .dispatchEvent(new CustomEvent('ionBlur'));
    await fixture.whenStable();
  }

  function countries(): string[] {
    return component
      .data()
      .bean_information.map((information) => information.country);
  }

  describe('leaving the mix field', () => {
    it('should keep all varieties of a blend when the mix was not changed', async () => {
      await open({
        beanMix: 'BLEND' as BEAN_MIX_ENUM,
        ...withVarieties(['Ethiopia', 'Brazil']),
      });

      await leaveMixField();

      expect(countries()).toEqual(['Ethiopia', 'Brazil']);
    });

    for (const mix of ['SINGLE_ORIGIN', 'UNKNOWN']) {
      it(`should keep only the first variety when a blend becomes ${mix}`, async () => {
        await open({
          beanMix: 'BLEND' as BEAN_MIX_ENUM,
          ...withVarieties(['Ethiopia', 'Brazil']),
        });

        await leaveMixField(mix);

        expect(component.data().beanMix).toBe(mix as BEAN_MIX_ENUM);
        expect(countries()).toEqual(['Ethiopia']);
      });
    }

    it('should keep the varieties added after switching back to a blend', async () => {
      await open({
        beanMix: 'BLEND' as BEAN_MIX_ENUM,
        ...withVarieties(['Ethiopia', 'Brazil']),
      });
      await leaveMixField('SINGLE_ORIGIN');

      await leaveMixField('BLEND');
      expect(countries()).toEqual(['Ethiopia']);

      component.data().bean_information.push({
        country: 'Kenya',
      } as IBeanInformation);
      await leaveMixField();

      expect(countries()).toEqual(['Ethiopia', 'Kenya']);
    });

    it('should keep all varieties of a blend stored with the name of its mix', async () => {
      await open({
        beanMix: BEAN_MIX_ENUM.BLEND,
        ...withVarieties(['Ethiopia', 'Brazil']),
      });

      await leaveMixField();

      expect(countries()).toEqual(['Ethiopia', 'Brazil']);
    });
  });

  describe('the form', () => {
    it('starts from the bean and leaves the fields nobody changed as they are', async () => {
      await open({ name: 'Guji', weight: 250, roast_custom: undefined });
      const before = JSON.stringify(component.data());

      expect(component.form.controls.name.value).toBe('Guji');
      expect(component.form.controls.weight.value).toBe(250);
      expect(JSON.stringify(component.data())).toBe(before);
    });

    it('writes a changed field into the bean', async () => {
      await open({ name: 'Guji' });

      component.form.controls.name.setValue('Guji Natural');
      component.form.controls.weight.setValue(500);

      expect(component.data().name).toBe('Guji Natural');
      expect(component.data().weight).toBe(500);
    });

    it('starts again from another bean it gets', async () => {
      await open({ name: 'Guji' });

      fixture.componentRef.setInput(
        'data',
        Object.assign(new Bean(), { name: 'Sidamo' }),
      );
      await fixture.whenStable();

      expect(component.form.controls.name.value).toBe('Sidamo');
    });

    it('shows the field for a custom roast once a custom roast is chosen', async () => {
      settings.bean_manage_parameters.roast = true;
      const element = await open();
      const customField = () =>
        element.querySelector('ion-input[name="roast_custom"]');
      expect(customField()).toBeNull();

      component.form.controls.roast.setValue('CUSTOM_ROAST' as ROASTS_ENUM);
      await fixture.whenStable();

      expect(customField()).not.toBeNull();
    });

    it('offers to finish only a stored bean', async () => {
      const finished = (element: HTMLElement) =>
        element.querySelector('ion-checkbox:not([name])');
      const unsaved = await open();
      expect(finished(unsaved)).toBeNull();

      const bean = new Bean();
      bean.config.uuid = 'stored';
      fixture.componentRef.setInput('data', bean);
      await fixture.whenStable();

      expect(finished(fixture.nativeElement as HTMLElement)).not.toBeNull();
    });

    it('shows the rating with its stars on a scale of 5 whole stars only', async () => {
      settings.bean_manage_parameters.rating = true;
      const fiveStars = await open({ rating: 3.256 });
      expect(fiveStars.querySelector('ion-badge').textContent.trim()).toBe(
        '3.26',
      );
      expect(fiveStars.querySelector('ngx-stars')).not.toBeNull();

      settings.bean_rating = 10;
      const tenPoints = await open({ rating: 3 });

      expect(tenPoints.querySelector('ngx-stars')).toBeNull();
    });

    it('formats the pin of the rating like every slider of the app', async () => {
      await open();

      expect(component.pinFormatter).toBe(rangePin);
    });
  });

  it('should suggest the roasters of the stored beans, leaving out beans without one', async () => {
    // Beans from old backups can lack the roaster altogether.
    storedBeans.set([{ roaster: 'Rösterei Nord' }, { roaster: undefined }]);
    await open();

    expect(component.storedRoasters()).toEqual(['Rösterei Nord']);
  });

  describe('the scale button', () => {
    beforeEach(() => {
      settings.bean_manage_parameters.weight = true;
    });

    const button = (element: HTMLElement) =>
      element.querySelector('ion-button');

    it('always shows in the browser', async () => {
      expect(button(await open())).not.toBeNull();
    });

    it('shows on a device while the scale is connected and takes its weight', async () => {
      onDevice = true;
      const devices = TestBed.inject(DeviceState);
      const element = await open();
      expect(button(element)).toBeNull();

      devices.setScale({} as BluetoothScale);
      weight = 18.5;
      await fixture.whenStable();
      (button(element) as HTMLElement).click();

      expect(component.data().weight).toBe(18.5);

      devices.setScale(null);
      await fixture.whenStable();
      expect(button(element)).toBeNull();
    });
  });

  describe('the required name', () => {
    beforeAll(() => {
      defineInput();
    });

    beforeEach(() => {
      settings.bean_manage_parameters.name = true;
      TestBed.inject(TranslateService).setTranslation('en', {
        BEAN: {
          VALIDATION: {
            NAME_REQUIRED: 'Please enter a name for these beans.',
          },
        },
      });
      TestBed.inject(TranslateService).use('en');
    });

    /** Ionic marks the field in its next render. */
    async function rendered(): Promise<void> {
      await fixture.whenStable();
      for (let frame = 0; frame < 3; frame++) {
        await new Promise((next) => requestAnimationFrame(next));
      }
    }

    it('is marked as an error with its reason once it is left empty, and no longer once filled', async () => {
      const field = (await open()).querySelector<HTMLIonInputElement>(
        'ion-input[name="name"]',
      );
      const native = await field.getInputElement();
      await rendered();

      expect(native.required).toBeTrue();
      expect(native.hasAttribute('aria-invalid')).toBeFalse();

      native.dispatchEvent(new FocusEvent('focus'));
      native.dispatchEvent(new FocusEvent('blur'));
      await rendered();

      expect(native.getAttribute('aria-invalid')).toBe('true');
      const description = native
        .getAttribute('aria-describedby')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent.trim())
        .filter(Boolean);
      expect(description).toEqual(['Please enter a name for these beans.']);

      native.value = 'Ethiopia Guji';
      native.dispatchEvent(new InputEvent('input'));
      native.dispatchEvent(new FocusEvent('blur'));
      await rendered();

      expect(component.data().name).toBe('Ethiopia Guji');
      expect(native.hasAttribute('aria-invalid')).toBeFalse();
    });
  });

  describe('choosing a date', () => {
    const CHOSEN = new Date('2026-11-20T00:00:00.000Z');
    const click = (): Event => {
      const event = new Event('click');
      Object.defineProperty(event, 'target', {
        value: document.createElement('input'),
      });
      return event;
    };

    it('in the browser stores the current time', async () => {
      await open();

      await component.chooseDate(click(), 'roastingDate');

      expect(
        Math.abs(
          new Date(component.data().roastingDate).getTime() - Date.now(),
        ),
      ).toBeLessThan(60_000);
    });

    describe('on a device', () => {
      beforeEach(async () => {
        onDevice = true;
        settings.bean_manage_parameters.buyDate = true;
        await open({ buyDate: '2026-01-01T00:00:00.000Z' });
      });

      it('opens the picker on today and stores and shows the chosen date', async () => {
        valuePicker.answer = {
          ok: true,
          value: { kind: 'chosen', date: CHOSEN },
        };

        await component.chooseDate(click(), 'buyDate');
        await fixture.whenStable();

        expect(component.data().buyDate).toBe('2026-11-20T00:00:00.000Z');
        expect(valuePicker.starts.length).toBe(1);
        expect(
          Math.abs(valuePicker.starts[0].getTime() - Date.now()),
        ).toBeLessThan(60_000);
        // The field shows the date it is given.
        expect(
          fixture.debugElement
            .query(By.directive(TransformDateDirective))
            .injector.get(TransformDateDirective).data,
        ).toBe('2026-11-20T00:00:00.000Z');
      });

      it('empties the field once the date is cleared', async () => {
        valuePicker.answer = { ok: true, value: { kind: 'cleared' } };

        await component.chooseDate(click(), 'buyDate');

        expect(component.data().buyDate).toBe('');
      });

      for (const answer of [
        { ok: true, value: { kind: 'cancelled' } },
        { ok: false, error: 'Activity destroyed' },
      ] as const) {
        it(`keeps the date when the pick is ${answer.ok ? 'cancelled' : 'failed'}`, async () => {
          valuePicker.answer = answer;

          await component.chooseDate(click(), 'buyDate');

          expect(component.data().buyDate).toBe('2026-01-01T00:00:00.000Z');
        });
      }
    });
  });
});
